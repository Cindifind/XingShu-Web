/**
 * 网页保活：打开 SSE 后服务器知道「这条会话还有人看着」。
 *
 * 页面关闭 → 连接自然断开；如果 AI 的 WebSocket 也断着且 60 秒内没人重连，
 * 服务器会主动退出房间（PresenceService），避免账号被挂在房间里。
 *
 * 这里只做保活，不消费业务数据：具体状态仍由 /api/state、/api/game 拉取，
 * 这样 SSE 不会把整份快照再推一遍。
 */
import { authToken, withAuthQuery } from './shared/auth'

let source: EventSource | null = null

export function connectPresence(path = '/api/sse'): void {
  if (source || typeof EventSource === 'undefined') return
  // 没 token 建连只会拿到 401；EventSource 断线会自动重试，等于反复刷「鉴权失败」日志。
  // 等用户绑定 token 后由页面重新调用一次即可。
  if (!authToken()) return
  // EventSource 不能带自定义头，AuthToken 只能拼在 query 上
  source = new EventSource(withAuthQuery(path))
  // hello / changed / ping 都不需要处理；收到就说明链路活着。
  source.addEventListener('hello', () => {})
  source.addEventListener('changed', () => {})
  source.addEventListener('ping', () => {})
  source.onerror = () => {
    // 断线由 EventSource 自己重连（正好对应「一分钟内重连不退出」）。
    // 这里不能 close()，否则浏览器不会再试。
  }
}

export function closePresence(): void {
  if (source) {
    source.close()
    source = null
  }
}
