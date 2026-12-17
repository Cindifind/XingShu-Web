/**
 * 网关接口地址。
 *
 * <p>网页不再假设「页面和网关同源」：接口一律拼到公网网关
 * https://astral.muqingxi.com:33221 上。页面本身也由这个网关发出时
 * （/app/、/console），浏览器仍按同源处理，不会多一次 CORS 预检。
 *
 * <p>本地调试要改连本地网关时，打开页面加参数：
 *  · ?apiBase=http://127.0.0.1:32112 —— 直接指定网关；
 *  · ?apiBase=same —— 回到当前页面所在主机（同源部署时用）。
 */
import { authToken } from './auth'

const ENV_API_BASE = typeof import.meta.env?.VITE_API_BASE === 'string'
  ? import.meta.env.VITE_API_BASE.trim()
  : undefined
const DEFAULT_API_BASE = ENV_API_BASE !== undefined
  ? (ENV_API_BASE === 'same' ? '' : trimSlash(ENV_API_BASE))
  : 'https://astral.muqingxi.com:33221'
const XINGSHU_GATEWAY_BASE = 'https://astralparty-xingshu.lanxichaxu.cn/web-play'

function trimSlash(base: string): string {
  return base.replace(/\/+$/, '')
}

/** 空字符串表示同源相对路径。 */
export function apiBase(): string {
  try {
    const override = new URL(window.location.href).searchParams.get('apiBase')
    // ?apiBase=same 回到当前页面所在主机；?apiBase=http://127.0.0.1:32112 指定其他网关
    if (override != null) return override === 'same' ? '' : trimSlash(override)
  } catch {
    // 非浏览器环境：用默认地址
  }
  if (ENV_API_BASE !== undefined) {
    return DEFAULT_API_BASE
  }
  // 星枢 QQ 机器人「趴网页」签发的 xsw_ 令牌自动路由到星枢全渠道免密网关，
  // 公共服（astral.muqingxi.com:8884）签发的令牌仍默认走 astral.muqingxi.com:33221。
  if (authToken().startsWith('xsw_')) {
    return XINGSHU_GATEWAY_BASE
  }
  return DEFAULT_API_BASE
}

/** HTTP：/api/... → 网关上的绝对地址；已经是绝对地址的原样返回。 */
export function apiUrl(path: string): string {
  if (!path.startsWith('/')) return path
  const base = apiBase()
  return base ? base + path : path
}

/** WebSocket：跨源时换成网关主机的 ws / wss；同源时沿用当前主机。 */
export function wsUrl(path: string): string {
  const base = apiBase()
  if (!base) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${proto}//${window.location.host}${path}`
  }
  return base.replace(/^http/, 'ws') + path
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
