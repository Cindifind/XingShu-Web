import { ART_CARDS, ART_HEROES, ART_MAP_PREVIEWS, ART_MAP_SCENES } from './artManifest'

/**
 * 客户端官方美术的地址表。
 *
 * <p>图片由 tools/build_web_art.py 从 AstralParty-Hub/public 压到 static/public/art，
 * 构建后挂在 /app/art/ 下（Vite 的 publicDir 会原样拷进 outDir）。
 *
 * <p>清单里没有的 id 一律返回空串：模板据此退回文字占位，
 * 不拼 URL 就不会在控制台打一串 404；客户端补图后重跑脚本即可自动生效。
 */
const BASE = import.meta.env.BASE_URL + 'art/'
const CARDS = new Set(ART_CARDS.map(String))
const HEROES = new Set(ART_HEROES.map(String))
const SCENES = new Set(ART_MAP_SCENES)
const PREVIEWS = new Set(ART_MAP_PREVIEWS)

/** Map_024 / map_24 / 024 → 024；拿不到数字返回空串 */
export function mapArtNo(mapKey?: string | null): string {
  const m = String(mapKey || '').match(/(\d+)\s*$/)
  return m ? m[1].padStart(3, '0') : ''
}

/** 手牌卡面（UT_HandCard_<cardId>） */
export function cardArt(cardId?: number | string | null): string {
  const id = String(Number(cardId) || 0)
  return CARDS.has(id) ? BASE + 'cards/' + id + '.webp' : ''
}

/** 英雄立绘（UT_Hero_Card_<heroId>）：棋盘棋子 / HUD 头像 / 玩家列表共用 */
export function heroArt(heroId?: number | string | null): string {
  const id = String(Number(heroId) || 0)
  return HEROES.has(id) ? BASE + 'heroes/' + id + '.webp' : ''
}

/** 地图横幅（UT_MapScene_<nnn>，800×220，没有就退回纯色） */
export function mapSceneArt(mapKey?: string | null): string {
  const no = mapArtNo(mapKey)
  return no && SCENES.has(no) ? BASE + 'scenes/' + no + '.webp' : ''
}

/** 地图方形预览（UT_MapPreview_<nnn>，380×380） */
export function mapPreviewArt(mapKey?: string | null): string {
  const no = mapArtNo(mapKey)
  return no && PREVIEWS.has(no) ? BASE + 'previews/' + no + '.webp' : ''
}

/**
 * 卡面的 CSS 背景写法：缺图返回 undefined，让 .hand-card 的渐变底露出来。
 * 手牌最宽 110px、卡面 244px，一屏十几张也只多几百 KB。
 */
export function cardStyle(cardId?: number | string | null): Record<string, string> | undefined {
  const url = cardArt(cardId)
  return url ? { backgroundImage: 'url("' + url + '")' } : undefined
}

/** 英雄头像的 CSS 背景写法：配合 .hero-face 的 background-size / position 裁到头部 */
export function heroStyle(heroId?: number | string | null): Record<string, string> | undefined {
  const url = heroArt(heroId)
  return url ? { backgroundImage: 'url("' + url + '")' } : undefined
}
