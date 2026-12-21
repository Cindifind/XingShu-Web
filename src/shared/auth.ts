/**
 * AuthToken 的存取与注入。
 *
 * <p>它是账号归属的唯一凭据：HTTP 走请求头 {@code X-Auth-Token}，
 * SSE / WebSocket 只能挂 query（浏览器既不给 EventSource 加头，也不给 WebSocket 加头）。
 *
 * 免密链接的两枚凭据必须来自同一 URL。xswtoken 仅在本次页面启动时使用。
 */
const STORAGE_KEY = 'xingshu.authToken'
let memoryToken: string | undefined
type LinkLogin = { token: string; xswtoken: string }
const credentialNames = ['authToken', 'authtoken', 'xswtoken', 'xswToken']

function adoptUrlToken(): LinkLogin | undefined {
  const url = new URL(window.location.href)
  const params = url.searchParams
  if (!credentialNames.some(name => params.has(name))) return
  const auth = [...params.getAll('authToken'), ...params.getAll('authtoken')]
  const external = [...params.getAll('xswtoken'), ...params.getAll('xswToken')]
  const token = auth.length === 1 ? auth[0].trim() : ''
  credentialNames.forEach(name => params.delete(name))
  if (external.length) {
    params.delete('key')
    // 外部免密链接不能指定接收凭据的任意网关。
    if (params.get('apiBase') !== 'same') params.delete('apiBase')
  }
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  if (external.length) return { token, xswtoken: external.length === 1 ? external[0].trim() : '' }
  if (token) setAuthToken(token)
}

let linkLogin = adoptUrlToken()
export function takeLinkLogin(): LinkLogin | undefined {
  const link = linkLogin
  linkLogin = undefined
  return link
}

export function authToken(): string {
  try {
    return memoryToken ?? localStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setAuthToken(token?: string | null): void {
  try {
    if (token) localStorage.setItem(STORAGE_KEY, token)
    else localStorage.removeItem(STORAGE_KEY)
    memoryToken = undefined
  } catch {
    memoryToken = token || ''
  }
}

export function clearAuthToken(): void {
  setAuthToken(null)
}

/** 把地址栏里的 authToken 摘掉（换绑 / 退出时用，免得刷新又从 URL 里捡回来）。 */
export function stripAuthTokenFromUrl(): void {
  try {
    const url = new URL(window.location.href)
    if (!credentialNames.some(name => url.searchParams.has(name))) return
    credentialNames.forEach(name => url.searchParams.delete(name))
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  } catch {
    /* ignore */
  }
}

/** 界面展示用：只留首尾几位，够确认是哪把 token，又不至于泄漏。 */
export function maskToken(token?: string | null): string {
  const t = (token || '').trim()
  if (!t) return ''
  return t.length <= 8 ? `${t.slice(0, 2)}***` : `${t.slice(0, 4)}***${t.slice(-2)}`
}

/** HTTP：统一挂到 X-Auth-Token 上。没有 token 时原样返回，让服务端回 401 并给出提示。 */
export function withAuthHeaders(base: Record<string, string> = {}): Record<string, string> {
  const token = authToken()
  return token ? { ...base, 'X-Auth-Token': token } : { ...base }
}

/** SSE / WS：URL 后面拼 authToken。 */
export function withAuthQuery(url: string): string {
  const token = authToken()
  if (!token) return url
  return url + (url.includes('?') ? '&' : '?') + 'authToken=' + encodeURIComponent(token)
}
