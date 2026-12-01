/**
 * AuthToken 的存取与注入。
 *
 * <p>它是账号归属的唯一凭据：HTTP 走请求头 {@code X-Auth-Token}，
 * SSE / WebSocket 只能挂 query（浏览器既不给 EventSource 加头，也不给 WebSocket 加头）。
 *
 * <p>来源优先级：{@code ?authToken=...} 只在页面打开时采纳一次（落盘后从地址栏摘掉），
 * 之后一律以 localStorage 为准 —— 这样用户在登录对话框里手填的 token 才能覆盖它，
 * 否则 URL 那份会永远压过用户的选择。
 */
const STORAGE_KEY = 'xingshu.authToken'

/** 首次打开时把 URL 上的凭据收进 localStorage，并把参数从地址栏摘掉。 */
function adoptUrlToken(): void {
  try {
    const url = new URL(window.location.href)
    const fromUrl = url.searchParams.get('authToken')
    if (!fromUrl) return
    localStorage.setItem(STORAGE_KEY, fromUrl)
    url.searchParams.delete('authToken')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  } catch {
    // 隐身模式 / 非浏览器环境：只能当没登录
  }
}

adoptUrlToken()

export function authToken(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function setAuthToken(token?: string | null): void {
  try {
    if (token) localStorage.setItem(STORAGE_KEY, token)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* 存不了就算了，本次页面生命周期内仍可用 URL 参数传 */
  }
}

export function clearAuthToken(): void {
  setAuthToken(null)
}

/** 把地址栏里的 authToken 摘掉（换绑 / 退出时用，免得刷新又从 URL 里捡回来）。 */
export function stripAuthTokenFromUrl(): void {
  try {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('authToken')) return
    url.searchParams.delete('authToken')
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
