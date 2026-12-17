/**
 * 页面之间跳转的地址。
 *
 * <p>同一份构建可能挂在两种位置：
 *  · {@code /app/}（vite base=/app/，Java 网关的 /app/play）——按当前 pathname 判断；
 *  · 站点根目录（EdgeOne 等静态宿主）——对局页直接用真实的 play.html，避免 /play 被 404。
 */
function appRoot(): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  if (base && base !== '/') return base;
  const p = window.location.pathname;
  if (p === '/app' || p.startsWith('/app/')) return '/app';
  return '';
}

function currentApiBaseParam(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('apiBase');
  } catch {
    return null;
  }
}

function withParams(path: string, params: URLSearchParams): string {
  const apiBase = currentApiBaseParam();
  if (apiBase != null && !params.has('apiBase')) params.set('apiBase', apiBase);
  const q = params.toString();
  return q ? `${path}?${q}` : path;
}

/** 网关开房页：/app/ 部署时是 /app/，子路径部署时是 <base>/，根路径部署时是 / */
export function gateHref(key = ''): string {
  const params = new URLSearchParams();
  const k = key.trim();
  if (k) params.set('key', k);
  return withParams(`${appRoot()}/`, params);
}

/** 对局页：/app/ 部署时是 /app/play，其余静态部署是 <base>/play.html */
export function playHref(key = '', opts?: { preview?: boolean; scene?: string }): string {
  const params = new URLSearchParams();
  if (opts?.preview) params.set('mode', 'preview');
  if (opts?.scene) params.set('scene', opts.scene);
  const k = key.trim();
  if (k) params.set('key', k);
  const root = appRoot();
  const path = root === '/app' ? '/app/play' : `${root}/play.html`;
  return withParams(path, params);
}
