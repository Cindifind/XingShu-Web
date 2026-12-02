/**
 * 页面之间跳转的地址。
 *
 * <p>dev（vite base=/app/）页面在 {@code /app/} 下，线上网关则把同一份构建挂在根路径；
 * 这里只按当前 pathname 判断所在目录，不写死 /app，换部署方式也不用改页面。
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

/** 对局页：/app/ 部署时是 /app/play，根路径部署时是 /play */
export function playHref(key = '', opts?: { preview?: boolean; scene?: string }): string {
  const params = new URLSearchParams();
  if (opts?.preview) params.set('mode', 'preview');
  if (opts?.scene) params.set('scene', opts.scene);
  const k = key.trim();
  if (k) params.set('key', k);
  const q = params.toString();
  return `${appRoot()}/play${q ? `?${q}` : ''}`;
}
