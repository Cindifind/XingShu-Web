import { reactive } from 'vue'
import { store } from './store'
import { authToken, withAuthQuery } from './shared/auth'
import type { GameView } from './types'

/**
 * 网页长连接：/api/web/ws（多账号 /api/s/{key}/web/ws）。
 *
 * <p>推送 = 精简状态 + 当前可操作选项（options[].id），没有 sn：
 * 页面只回「我要做哪件事」，序号由网关按 pending 自动取。
 *
 * <p>推送是省流格式，合并时要注意：
 *  · mapGraph / mapNodes / lands 只在换图那一帧下发，其余帧必须沿用上一份；
 *  · logs 只给增量（按 seq 追加），GameLog 自己累计去重；
 *  · pending 不带 sn，也不带别人的 data。
 *
 * <p>重连不由本模块负责：PlayView 的定时器看 live.open / live.lastAt，
 * 断线（4 秒没消息）就退回 1.2s 轮询 /api/game，恢复后再停轮询。
 */
export const live = reactive({
  open: false,
  /** 最后一次收到消息的时间（含 heart / ack），用来判断链路是否还活着 */
  lastAt: 0,
  count: 0,
  error: '',
})

let ws: WebSocket | null = null
let retry = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined
let stopped = true

/** 页面在 /app/ 下，接口在根路径；多账号页面带 ?key=<会话key> */
function wsUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const key = new URLSearchParams(location.search).get('key') || ''
  const path = key ? '/api/s/' + encodeURIComponent(key) + '/web/ws' : '/api/web/ws'
  // WebSocket 在浏览器里设不了自定义头，AuthToken 只能挂 query
  return withAuthQuery(proto + '//' + location.host + path)
}

export function startLive(): void {
  stopped = false
  open()
}

export function stopLive(): void {
  stopped = true
  if (retryTimer) clearTimeout(retryTimer)
  retryTimer = undefined
  if (ws) {
    ws.onclose = null
    ws.onerror = null
    ws.close()
    ws = null
  }
  live.open = false
}

function open(): void {
  if (stopped || typeof WebSocket === 'undefined') return
  try {
    ws = new WebSocket(wsUrl())
  } catch (e: any) {
    live.error = '无法建立长连接：' + (e?.message ?? String(e))
    scheduleRetry()
    return
  }
  ws.onopen = () => {
    live.open = true
    live.error = ''
    live.lastAt = Date.now()
    retry = 0
  }
  ws.onmessage = (ev) => {
    live.lastAt = Date.now()
    live.count++
    let msg: any
    try {
      msg = JSON.parse(String(ev.data))
    } catch {
      return
    }
    // 只有 turn 带 game；hello / ping / ack / error 只当保活
    if (msg && msg.t === 'auth-required') {
      // URL 里没带上 token 时用首包补一次，补不上就提示用户去登录
      const token = authToken()
      if (token && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ authToken: token }))
      } else {
        live.error = '未登录：缺少 AuthToken'
      }
      return
    }
    if (msg && msg.game) applyTurn(msg)
  }
  ws.onerror = () => {
    live.error = '长连接异常'
  }
  ws.onclose = () => {
    live.open = false
    ws = null
    scheduleRetry()
  }
}

function scheduleRetry(): void {
  if (stopped || retryTimer) return
  const delay = Math.min(8000, 500 + retry * 700)
  retry++
  retryTimer = setTimeout(() => {
    retryTimer = undefined
    open()
  }, delay)
}

/** 把一帧推送并进 store.view：缺的地图 / 日志沿用上一份，其余整块替换 */
export function applyTurn(msg: any): void {
  const prev: any = store.view || {}
  const prevGame: any = prev.game || {}
  const game: any = { ...(msg.game || {}) }
  for (const k of ['mapGraph', 'mapNodes', 'lands', 'logs']) {
    if (game[k] == null && prevGame[k] != null) game[k] = prevGame[k]
  }
  const next: any = { ...prev, ...msg }
  next.game = game
  store.view = next as GameView
  store.connError = ''
}
