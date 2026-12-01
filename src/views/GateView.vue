<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { api, toast } from '../api'
import ToastHost from '../components/ToastHost.vue'
import { PHASE_TEXT } from '../domain/lands'
import { setAuthToken } from '../shared/auth'
import type { ConnState, LogLine } from '../types'

/**
 * 网关页（原 gate_ui.html）。
 *
 * <p>/api/state 返回的是 state map 直出（没有 ok 字段），/api/events?since= 才有 seq。
 * 账号密码只用于本次登录，登录成功后密码框立刻清空，本地只留手机号方便下次填。
 */
const st = reactive<ConnState>({})

const phone = ref(localStorage.getItem('xingshu.phone') || '')
const password = ref('')
const deviceId = ref('')

const lines = ref<LogLine[]>([])
const lastSeq = ref(0)
const paused = ref(false)
const busy = ref(false)
const logBox = ref<HTMLElement | null>(null)

/** 构建产物在 /app/ 下，所以链接必须带上 base（dev 时 base 是 /） */
const playHref = import.meta.env.BASE_URL + 'play.html'

let timer: ReturnType<typeof setInterval> | undefined

const phase = computed(() => st.phase || 'idle')
const phaseText = computed(() => PHASE_TEXT[phase.value] || phase.value)
const badgeCls = computed(() => ({
  on: phase.value === 'connected',
  err: phase.value === 'error',
  wait: phase.value === 'authorizing' || phase.value === 'connecting' || phase.value === 'paused',
}))

const loginDisabled = computed(() => phase.value === 'authorizing' || phase.value === 'connecting')
const logoutDisabled = computed(() => phase.value === 'loggedout' || phase.value === 'idle')

const hint = computed(() => st.autoLogin
  ? '已保存 accessToken，刷新页面或重启服务都会自动续登，不需要再输密码。'
  : '密码只在本进程内存中使用，登录成功后立刻清掉，本地只保存 accessToken（30 天有效）。登录成功后浏览器会存下 AuthToken（X-Auth-Token），之后所有接口、SSE、WebSocket 都靠它确认账号归属。')

function fmtUptime(sec?: number) {
  if (!sec) return '-'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return (h ? h + 'h ' : '') + (h || m ? m + 'm ' : '') + s + 's'
}

const cells = computed(() => {
  const s = st
  return [
    { k: '阶段', v: phaseText.value, mono: false },
    { k: '会话 ID', v: String(s.sessionId || '-'), mono: true },
    { k: '昵称', v: s.nick || '-', mono: false },
    { k: '延迟', v: typeof s.pingMs === 'number' && s.pingMs >= 0 ? s.pingMs + ' ms' : '-', mono: false },
    { k: '已保活', v: fmtUptime(s.uptimeSec), mono: false },
    { k: '心跳次数', v: String(s.beats || 0), mono: false },
    { k: '服务器时间', v: s.serverTime || '-', mono: true },
    { k: '重连次数', v: String(s.reconnects || 0), mono: false },
    { k: '账号', v: s.phone || '-', mono: true },
    { k: '凭据', v: s.hasPassword ? '密码（本次）' : s.hasAccessToken ? 'accessToken' : '无', mono: false },
  ]
})

/** 所有会写服务端的按钮都走这里：busy 期间不重复发，错误原样 toast */
async function call<T = any>(path: string, body?: unknown): Promise<T | null> {
  if (busy.value) return null
  busy.value = true
  try {
    const data = await api<T>(path, body)
    const any = data as any
    if (any && !any.ok && any.error) toast(any.error)
    else if (any && any.msg) toast(any.msg)
    return data
  } finally {
    busy.value = false
  }
}

async function login() {
  const p = phone.value.trim()
  if (!p) { toast('先填手机号'); return }
  // 先取密码再清空：清空是给用户看的，不是给请求用的
  const pw = password.value
  localStorage.setItem('xingshu.phone', p)
  password.value = ''
  const data = await call<any>('/api/login', { phone: p, password: pw, deviceId: deviceId.value.trim() })
  // 登录成功服务端会回发 AuthToken：存下来，后续所有请求都带上它
  if (data && data.ok && data.authToken) setAuthToken(String(data.authToken))
}

async function logout() {
  await call('/api/logout', {})
}

function appendLog(items: LogLine[]) {
  if (!items.length) return
  items.forEach((e) => lines.value.push(e))
  if (lines.value.length > 600) lines.value.splice(0, lines.value.length - 600)
  if (paused.value) return
  nextTick(() => {
    const box = logBox.value
    if (box) box.scrollTop = box.scrollHeight
  })
}

async function tick() {
  // 服务重启的瞬间会失败，下一轮自然恢复
  const s = await api<ConnState>('/api/state')
  if (s && s.ok !== false) Object.assign(st, s)
  else if (s && s.error) st.error = s.error

  const ev = await api<{ events?: LogLine[]; lastSeq?: number }>('/api/events?since=' + lastSeq.value)
  if (ev && ev.ok !== false && Array.isArray(ev.events) && ev.events.length) {
    appendLog(ev.events)
    lastSeq.value = Number(ev.lastSeq || lastSeq.value)
  }
}

function clearLog() {
  lines.value = []
}

onMounted(() => {
  tick()
  timer = setInterval(tick, 1000)
})

onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <header>
    <h1>星宿 · 网页网关</h1>
    <span class="sub">脱离客户端 · 账号密码登录 · 5 秒心跳保活</span>
    <span class="badge" :class="badgeCls">{{ phaseText }}</span>
    <a class="navlink" :href="playHref">进入对局 →</a>
  </header>

  <main class="gate">
    <section class="card">
      <h2>登录</h2>
      <label for="phone">手机号</label>
      <input id="phone" v-model="phone" placeholder="135xxxxxxxx" autocomplete="username" />
      <label for="password">密码</label>
      <input
        id="password"
        v-model="password"
        type="password"
        placeholder="首次登录需要，之后用 accessToken 续登"
        autocomplete="current-password"
        @keydown.enter="login"
      />
      <label for="deviceId">设备号（可留空）</label>
      <input id="deviceId" v-model="deviceId" placeholder="留空则用上次/默认设备号" />
      <div class="row">
        <button class="primary" :disabled="loginDisabled" @click="login">登录</button>
        <button @click="call('/api/reconnect', {})">重连</button>
      </div>
      <div class="row">
        <button class="danger" :disabled="logoutDisabled" @click="logout">退出登录</button>
      </div>
      <p class="hint">{{ hint }}</p>
    </section>

    <section>
      <div class="card" style="margin-bottom:16px;">
        <h2>连接状态</h2>
        <div class="grid">
          <div v-for="c in cells" :key="c.k" class="kv">
            <div class="k">{{ c.k }}</div>
            <div class="v" :class="{ mono: c.mono }">{{ c.v }}</div>
          </div>
        </div>
        <p class="hint" style="color:var(--err); min-height:1.6em; margin-bottom:0;">{{ st.error || '' }}</p>
      </div>

      <div class="card">
        <div class="toolbar">
          <h2 style="margin:0;">运行日志</h2>
          <div class="spacer"></div>
          <button @click="paused = !paused">{{ paused ? '继续滚动' : '暂停滚动' }}</button>
          <button @click="clearLog">清屏</button>
        </div>
        <div ref="logBox" class="log tall">
          <div v-for="(e, i) in lines" :key="i" :class="e.level || 'info'">
            <span class="t">{{ e.t }}</span>{{ e.msg }}
          </div>
        </div>
      </div>
    </section>
  </main>

  <ToastHost />
</template>
