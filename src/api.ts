import { reactive } from 'vue'
import { store } from './store'
import { withAuthHeaders } from './shared/auth'

/** POST/GET 统一入口：网络异常也返回 {ok:false,error}，调用方不用写 try/catch */
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  try {
    const res = await fetch(path, body === undefined
      ? { headers: withAuthHeaders() }
      : {
          method: 'POST',
          headers: withAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(body),
        })
    return (await res.json()) as T
  } catch (e: any) {
    return { ok: false, error: '请求失败：' + (e?.message ?? String(e)) } as T
  }
}

export const toastState = reactive({ msg: '', show: false })
let toastTimer: ReturnType<typeof setTimeout> | undefined

export function toast(msg: string, ms = 2400) {
  toastState.msg = msg
  toastState.show = true
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastState.show = false }, ms)
}

/**
 * 发完之后要让页面立刻重拉一次 /api/game：由视图在挂载时注册。
 * 不直接 import 视图，避免 store ←→ 视图循环依赖。
 */
let refreshHook: (() => void) | null = null
export function setRefreshHook(fn: (() => void) | null) {
  refreshHook = fn
}

/**
 * /api/act 的唯一入口。
 *
 * <p>沿用 Python 版的语义：busy 期间只发一条（防连点重复发包），
 * 成功后 toast 出真实协议名与字节数，失败把网关的 error 原样抛给用户
 * （网关的报错里会写「现在该处理 xxx（sn=...）」这种可执行提示）。
 */
export async function act(body: Record<string, any>): Promise<void> {
  if (store.busy) return
  store.busy = true
  try {
    const r = await api<any>('/api/act', body)
    if (r && r.ok) {
      const s = r.sent || {}
      toast('已发送 ' + (s.type || body.action) + (s.bytes ? '（' + s.bytes + ' 字节）' : ''))
    } else {
      toast((r && r.error) || '发送失败')
    }
  } finally {
    store.busy = false
    setTimeout(() => { if (refreshHook) refreshHook() }, 350)
  }
}
