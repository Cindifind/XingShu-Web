import { authToken } from './auth'

const endpoint = 'https://muqingxi.com:2345/proxy/xingshuSession'
const XINGSHU_GATEWAY_BASE = 'https://astralparty-xingshu.lanxichaxu.cn/web-play'
const override = new URL(window.location.href).searchParams.get('apiBase')
  ?? import.meta.env?.VITE_API_BASE?.trim()
const fixed = override === 'same' ? '' : override?.replace(/\/+$/, '')
const routes = new Map<string, Promise<string>>()
let active: { token: string; base: string } | undefined

async function discover(token: string): Promise<string> {
  const res = await fetch(endpoint, {
    headers: { 'x-auth-token': token },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error('查询会话服务器失败 HTTP ' + res.status)
  const data = await res.json()
  const raw = typeof data?.url === 'string' ? data.url.trim() : ''
  if (!raw || /[?#@\\\s]/.test(raw)) throw new Error('会话服务器地址无效')
  const url = new URL(raw.includes('://') ? raw : 'https://' + raw)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && location.protocol === 'http:')) {
    throw new Error('会话服务器协议无效')
  }
  return url.href.replace(/\/+$/, '')
}

export function resetRoutes() {
  routes.clear()
  active = undefined
}

export async function sessionBase(token: string): Promise<string> {
  if (fixed !== undefined) return fixed
  if (!token) return 'https://astral.muqingxi.com:33221'
  // 星枢 QQBot「趴网页」签发的 xsw_ 令牌直连星枢全渠道免密网关，避免调度池未配置星枢私钥时 401
  if (token.startsWith('xsw_')) {
    if (token === authToken()) active = { token, base: XINGSHU_GATEWAY_BASE }
    return XINGSHU_GATEWAY_BASE
  }
  let pending = routes.get(token)
  if (!pending) {
    pending = discover(token)
    routes.set(token, pending)
  }
  try {
    const base = await pending
    if (routes.get(token) === pending && token === authToken()) active = { token, base }
    return base
  } catch (err) {
    if (routes.get(token) === pending) routes.delete(token)
    throw err
  }
}

export function apiBase(): string {
  if (fixed !== undefined) return fixed
  const cur = authToken()
  if (cur.startsWith('xsw_')) return XINGSHU_GATEWAY_BASE
  return active?.token === cur ? active?.base ?? '' : ''
}

export function wsUrl(path: string, base: string): string {
  return (base || window.location.origin).replace(/^http/, 'ws') + path
}

/**
 * public/ 下的静态资源（brand / catalog / boards / platform-tiles …）。
 *
 * <p>跟着 vite base 走：构建到 /app/ 时是 /app/xxx，部署在站点根目录时是 /xxx，
 * 不用在页面里写死 /app/。
 */
export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}
