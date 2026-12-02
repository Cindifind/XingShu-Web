/**
 * 页面之间跳转的地址。
 *
 * <p>同一份构建可能挂在两种位置：
 *  · {@code /app/}（vite base=/app/，Java 网关的 /app/play）——按当前 pathname 判断；
 *  · 站点根目录（EdgeOne 等静态宿主）——对局页直接用真实的 play.html，避免 /play 被 404。
 */
function appRoot(): string {
  const p = window.location.pathname;
  if (p === '/app' || p.startsWith('/app/')) return '/app';
  return '';
}

function withKey(path: string, key: string): string {
  const k = key.trim();
  return k ? `${path}?key=${encodeURIComponent(k)}` : path;
}

/** 网关开房页：/app/ 部署时是 /app/，根路径部署时是 / */
export function gateHref(key = ''): string {
  return withKey(`${appRoot()}/`, key);
}

/** 对局页：/app/ 部署时是 /app/play，根目录部署时是真实的 /play.html */
export function playHref(key = '', opts?: { preview?: boolean; scene?: string }): string {
  const params = new URLSearchParams();
  if (opts?.preview) params.set('mode', 'preview');
  if (opts?.scene) params.set('scene', opts.scene);
  const k = key.trim();
  if (k) params.set('key', k);
  const q = params.toString();
  const root = appRoot();
  const path = root ? `${root}/play` : '/play.html';
  return `${path}${q ? `?${q}` : ''}`;
}
