<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { act, api, toast } from '../api'
import { game, mePlayer, store } from '../store'
import { defaultMapOf, heroLabel, modeById, modeList, modeMaps } from '../domain/catalog'
import { DIFFICULTY_TEXT } from '../domain/lands'
import Btn from './Btn.vue'
import type { RoomEntry } from '../types'

/**
 * 操作面板（原 play_ui.html 的 renderActions）：只负责**局外**。
 *
 * <p>无房间 → 建房/加入；1 → 准备开局；10 → 选英雄；
 * 15/20 → 确认皮肤 + 上报加载；30 → 退出。
 * 对局中（state 25）的待处理不在这里：服务端下发需要回应的协议时直接在地图上弹窗
 * （见 ActionModal），右侧操作台只留选中卡 / 技能的详情。
 */
const g = game
const me = mePlayer
const state = computed(() => Number(game.value.state || 0))

// ---------------------------------------------------------------- 建房 / 加入
const modes = computed(() => modeList())
const modeSel = ref(0)
const mapSel = ref(0)
const diffSel = ref(0)
const labelSel = ref(0)
const roomName = ref('')
const roomPwd = ref('')
const joinId = ref('')

const maps = computed(() => modeMaps(modeSel.value))
const hasDifficulty = computed(() => !!modeById(modeSel.value)?.hasDifficulty)
const pveMode = computed(() => modeById(modeSel.value)?.kind === 'pve')
const labelOptions = computed<string[]>(() => modeById(modeSel.value)?.labels || ['无标签'])

const rooms = ref<RoomEntry[]>([])
const roomsMsg = ref('')
const roomsFail = ref(false)

/** 换模式：地图回默认、难度开关跟着模式走、标签重置、旧房间列表作废 */
function syncForm() {
  const spec = modeById(modeSel.value)
  const list = maps.value
  const def = defaultMapOf(modeSel.value)
  mapSel.value = !list.length ? 0 : (list.some((m) => m.id === def) ? def : Number(list[0].id))
  // PVE 建房实测只有难度 0 能过（传 2 会被服务端回 10010 ConfigErr）；PVP 缺省仍是噩梦
  diffSel.value = spec?.hasDifficulty ? (spec.kind === 'pve' ? 0 : 2) : 0
  labelSel.value = 0
  rooms.value = []
  roomsMsg.value = ''
  roomsFail.value = false
}

// 模式表异步到达：默认选第一个
watch(modes, (list) => {
  if (list.length && !modeSel.value) modeSel.value = Number(list[0].id)
}, { immediate: true })
watch(modeSel, syncForm)

async function createRoom() {
  const payload: Record<string, any> = {
    action: 'createRoom',
    mode: Number(modeSel.value || 1),
    mapId: Number(mapSel.value || 0),
    roomLabel: Number(labelSel.value || 0),
  }
  // 只有该模式真的有难度选项时才传，否则会把「模式没有难度」变成参数错误
  if (hasDifficulty.value) payload.difficulty = Number(diffSel.value)
  const name = roomName.value.trim()
  if (name) payload.name = name
  const pwd = roomPwd.value.trim()
  if (pwd) payload.password = pwd
  await act(payload)
}

async function joinRoom() {
  const roomId = Number(String(joinId.value).trim())
  if (!roomId) { toast('先填房间号'); return }
  await act({ action: 'joinRoom', roomId })
}

/** 房间列表：QueryRoomC2S 按模式查，也是「房号记错 / 房间解散」的兜底 */
async function showRoomList() {
  const mode = Number(modeSel.value || 4)
  roomsFail.value = false
  rooms.value = []
  roomsMsg.value = '正在查模式 ' + mode + ' 的房间列表…'
  const r = await api<any>('/api/rooms?mode=' + mode)
  if (!r || !r.ok) {
    roomsFail.value = true
    roomsMsg.value = '房间列表获取失败：' + ((r && r.error) || '网关无响应')
    return
  }
  const list: RoomEntry[] = r.rooms || []
  rooms.value = list
  roomsMsg.value = list.length
    ? '共 ' + list.length + ' 个房间（模式 ' + mode + '）：'
    : '这个模式现在没有可加入的房间（服务端返回 0 个）。'
}

// ---------------------------------------------------------------- 房间状态
const isReady = computed(() => !!mePlayer.value?.ready)
const curHero = computed(() => Number(mePlayer.value?.heroId || 0))
const heroes = computed(() => store.heroData?.heroes || [])

const roomTitle = computed(() =>
  [game.value.modeName, game.value.mapName].filter(Boolean).join(' · '))
const roomDiff = computed(() => {
  const d = game.value.difficulty
  if (d == null || Number(d) === 0) return ''
  return ' · 难度 ' + (DIFFICULTY_TEXT[Number(d)] || d)
})

function chooseHero(heroId: number) {
  act({ action: 'chooseHero', heroId })
}

// ---------------------------------------------------------------- 游戏中
const lastErr = computed(() => game.value.lastError || null)

/** 服务端错误码 → 人话（建房 / 进房失败基本就这几个） */
const ERR_TEXT: Record<number, string> = {
  10010: '参数组合被拒绝（ConfigErr）：PVE 建房要用难度「普通(0)」且 upgradePlan=5',
  11000: '房间不存在或已开局（房号 / roomServerId 不对）',
  11016: '这张地图当前没开放（合作挑战实测只有 82017 森秋幻境能建）',
  11022: '同一个 sn 已经发过了，等服务器下发新的动作再点',
  11085: 'PVE 中途退房的惩罚冷却中，几分钟后才能再建房（PVP 不受限）',
}
function errText(code: any): string {
  return ERR_TEXT[Number(code || 0)] || ''
}

/**
 * 大厅阶段被拒的建房 / 进房请求。
 *
 * <p>act 只回「已发送」，真正的结果在回包里；不挂成提示条的话，
 * 点「建房」失败看起来就是「没反应」。
 */
const lobbyErr = computed(() => {
  const e: any = lastErr.value
  if (!e || !e.err) return null
  if (!/^(CreateRoomC2S|JoinRoomC2S|SearchRoomC2S|QueryRoomC2S)$/.test(String(e.proto || ''))) return null
  return { err: Number(e.err), proto: String(e.proto), t: e.t || '', hint: errText(e.err) }
})

// ---------------------------------------------------------------- 高级：直接发
const rawJson = ref('{"action": "exitRoom", "exitType": 3}')

async function sendRaw() {
  let body: any
  try {
    body = JSON.parse(rawJson.value)
  } catch (e: any) {
    toast('JSON 解析失败：' + (e?.message || e))
    return
  }
  await act(body)
}
</script>

<template>
  <!-- ==================== 没有房间：建房 / 加入 ==================== -->
  <template v-if="!g.roomId">
    <p class="hint">先选模式（PVE 选「合作挑战」，建房难度用「普通」），地图名会联动；房间名留空就用「模式 · 地图」。</p>
    <div class="row">
      <select v-model.number="modeSel">
        <template v-if="modes.length">
          <option v-for="m in modes" :key="m.id" :value="m.id">
            {{ m.kind === 'pve' ? '[PVE] ' : '[PVP] ' }}{{ m.name }}{{ m.seasonal ? '（限时）' : '' }}
          </option>
        </template>
        <option v-else :value="1">标准模式</option>
      </select>
      <select v-model.number="mapSel">
        <template v-if="maps.length">
          <option v-for="m in maps" :key="m.id" :value="m.id">
            {{ m.name }}（{{ m.id }}）{{ m.hasStory ? ' · 剧情' : '' }}
          </option>
        </template>
        <option v-else :value="0">跟随服务器默认地图</option>
      </select>
    </div>
    <div class="row">
      <select v-if="hasDifficulty" v-model.number="diffSel">
        <option v-for="(n, i) in DIFFICULTY_TEXT" :key="i" :value="i">
          难度：{{ n }}{{ pveMode && i > 0 ? '（PVE 实测会回 10010）' : '' }}
        </option>
      </select>
      <select v-model.number="labelSel">
        <option v-for="(n, i) in labelOptions" :key="i" :value="i">标签：{{ n }}</option>
      </select>
    </div>
    <div class="row">
      <input v-model="roomName" type="text" placeholder="房间名（留空 = 模式 · 地图）" />
      <input v-model="roomPwd" type="text" maxlength="12" placeholder="密码（可空，最长12位）" />
    </div>
    <div class="row">
      <Btn :run="createRoom" primary>建房</Btn>
    </div>
    <div v-if="lobbyErr" class="action">
      <p class="hint" style="color:#ff8a8a">
        上一次 {{ lobbyErr.proto }} 被服务端拒绝：err={{ lobbyErr.err }}
        <template v-if="lobbyErr.hint">（{{ lobbyErr.hint }}）</template>
        <span class="meta"> {{ lobbyErr.t }}</span>
      </p>
    </div>
    <div class="row">
      <input v-model="joinId" type="text" placeholder="房间号" />
      <Btn :run="joinRoom">加入房间</Btn>
      <Btn :run="showRoomList">房间列表</Btn>
    </div>
    <p v-if="roomsMsg" class="hint" :style="roomsFail ? 'color:#ff8a8a' : ''">{{ roomsMsg }}</p>
    <div v-if="rooms.length" class="opt-list">
      <Btn
        v-for="r in rooms"
        :key="r.roomId"
        :payload="{ action: 'joinRoom', roomId: r.roomId, roomServerId: r.roomServerId }"
        :primary="!r.isPwd"
        :ghost="r.isPwd"
      >
        <span class="ot">#{{ r.roomId }}{{ r.isPwd ? '（密码房）' : '' }} · {{ r.mapName || ('地图' + r.mapId) }} · {{ r.modeName }} · {{ r.playerCount }} 人{{ r.difficulty ? ' · 难度 ' + r.difficulty : '' }}</span>
        <span class="od">房主 {{ r.masterId }} · roomServerId {{ r.roomServerId }}</span>
      </Btn>
    </div>
  </template>

  <!-- ==================== 等待开局 ==================== -->
  <template v-else-if="state === 1">
    <p class="hint">房间 #{{ g.roomId }}{{ roomTitle ? ' · ' + roomTitle : '' }}{{ roomDiff }}{{ g.watchCode ? ' · 观战码 ' + g.watchCode : '' }}，等所有人准备后由房主开局。</p>
    <div class="row">
      <Btn :payload="{ action: 'ready', isReady: !isReady }" :primary="!isReady">
        {{ isReady ? '取消准备' : '准备' }}
      </Btn>
      <Btn :payload="{ action: 'start', isAddBot: true }" primary>带机器人开局</Btn>
    </div>
    <div class="row">
      <Btn :payload="{ action: 'exitRoom', exitType: 3 }" danger>退出房间</Btn>
    </div>
  </template>

  <!-- ==================== 选英雄 ==================== -->
  <template v-else-if="state === 10">
    <p class="hint">点英雄头像选人（发 ChoiceHeroC2S2，即时生效），满意后点「确定英雄」再选皮肤。</p>
    <div v-if="heroes.length" class="hero-grid">
      <button
        v-for="h in heroes"
        :key="h.id"
        type="button"
        :class="{ sel: curHero === h.id }"
        @click="chooseHero(h.id)"
      >
        <span class="hn">{{ h.name || ('#' + h.id) }}</span>
        <span class="ht">{{ h.title || '' }}</span>
        <span class="hid">#{{ h.id }}</span>
      </button>
    </div>
    <p v-else class="hint">英雄目录加载中…（网关读 static/xingshu/hero_catalog.json，缺文件跑 tools/generate_hero_catalog.py）</p>
    <div class="row">
      <Btn :payload="{ action: 'affirmHero', auto: true }">随机英雄</Btn>
      <Btn :payload="{ action: 'affirmHero', auto: false }" primary>确定英雄</Btn>
    </div>
    <p class="hint">当前英雄：{{ curHero ? heroLabel(curHero) : '未分配' }}</p>
  </template>

  <!-- ==================== 选皮肤 / 准备 ==================== -->
  <template v-else-if="state === 15 || state === 20">
    <p class="hint">确认皮肤（当前英雄：{{ heroLabel(me?.heroId) }}）后，网页端直接上报加载进度 100% 即可进入棋盘。</p>
    <div class="row">
      <Btn :payload="{ action: 'chooseSkin', heroId: curHero, affirmed: true }" primary>确认皮肤</Btn>
      <Btn :payload="{ action: 'loadProgress', progress: 100 }">上报加载 100%</Btn>
    </div>
  </template>

  <!-- ==================== 对局结束 ==================== -->
  <template v-else-if="state === 30">
    <p class="hint">对局结束。</p>
    <div class="row">
      <Btn :payload="{ action: 'exitRoom', exitType: 3 }" primary>退出房间</Btn>
    </div>
  </template>

  <template v-else>
    <p class="hint">等待状态同步…</p>
  </template>

  <details>
    <summary>高级：直接发一条 C2S</summary>
    <textarea v-model="rawJson" spellcheck="false"></textarea>
    <div class="row">
      <Btn :run="sendRaw">发送</Btn>
    </div>
    <p class="hint">动作名见网关 <code>/api/act</code>；不需要填 sn，网关按 pending 自动取。</p>
  </details>
</template>
