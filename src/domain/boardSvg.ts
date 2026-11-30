import type { GameSnapshot } from '../types'
import { boardLayout } from './board'
import { landFill, landNameOf, playerColor } from './lands'
import { heroArt } from './art'

/**
 * 棋盘 SVG。
 *
 * <p>故意仍然拼字符串 + v-html，而不是拆成几百个 <circle> 组件：
 * 一张 69~100 格的图一次要画上千个图元，字符串方案实测更快，
 * 也和原 play_ui.html 的渲染结果逐像素一致（点位、字号、错开规则都不用重新验）。
 *
 * <p>配色照客户端：ink 描边的轨道 + paper 底色 + 粉色可走格 + 黄色已选格，
 * 棋子直接贴英雄立绘（UT_Hero_Card_*，裁到头部），没有立绘时退回彩色字母。
 *
 * <p>重绘靠 signature 挡住：1.2s 轮询每次都会拿到新的 game 对象，
 * 但只要棋盘相关字段没变就不换 innerHTML，否则鼠标下的虚线光圈会被抽掉。
 */
const INK = '#25252e'
const PAPER = '#faf9f6'
const PINK = '#ff2794'
const YELLOW = '#ffbf00'
/** 选中卡 / 技能时的合法目标格：青色，和移动用的粉色分开 */
const TEAL = '#22b8a6'

export function boardSignature(
  g: GameSnapshot,
  cands: number[],
  picks: number[] = [],
  unitPicks: number[] = [],
  valid: number[] = [],
): string {
  const lands = g.lands || []
  const me = (g.players || []).find((p) => p.isSelf)
  return JSON.stringify([
    g.mapKey, g.mapMatch, Object.keys(g.mapNodes || {}).length,
    lands.map((l) => l.nodeId + ':' + l.landType + ':' + (l.isCloudPoint ? 1 : 0)),
    (g.players || []).map((p) => [p.id, p.nodeId, p.heroId, p.nick, p.hp]),
    (g.monsters || []).map((m) => [m.id, m.nodeId, m.hp, m.name || m.nick]),
    cands, picks, unitPicks, valid, me && me.nodeId,
  ])
}

const esc = (v: unknown) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function renderBoardSvg(
  g: GameSnapshot,
  cands: number[],
  picks: number[] = [],
  unitPicks: number[] = [],
  valid: number[] = [],
): string {
  const lands = g.lands || []
  const me = (g.players || []).find((p) => p.isSelf)
  const svg: string[] = []
  svg.push('<defs>' +
    '<radialGradient id="glow" cx="50%" cy="50%" r="50%">' +
    '<stop offset="0%" stop-color="' + PINK + '" stop-opacity=".1"/>' +
    '<stop offset="100%" stop-color="' + PINK + '" stop-opacity="0"/></radialGradient>' +
    // 纸面板上的半调网点，和客户端面板同一种颗粒
    '<pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">' +
    '<circle cx="2" cy="2" r="1.1" fill="' + INK + '" fill-opacity=".07"/></pattern>' +
    '</defs>')
  svg.push('<rect x="0" y="0" width="1000" height="1000" fill="url(#dots)"/>')
  svg.push('<circle cx="500" cy="500" r="400" fill="url(#glow)"/>')

  if (!lands.length) {
    svg.push('<text x="500" y="500" text-anchor="middle" fill="#83818f" font-size="18">等待服务器下发棋盘…</text>')
    return svg.join('')
  }

  const layout = boardLayout(g)
  const pos = layout.pos
  const graph = g.mapGraph || {}
  const P = (id: number) => pos[id]

  // 连线：按真实邻接表去重（u<v），不再把所有格子串成一条假环。
  // 两层：先粗 ink 打底再叠一条 paper，出来就是客户端那种"带描边的轨道"。
  const drawn = new Set<string>()
  Object.keys(graph).forEach((k) => {
    const a = Number(k)
    const pa = pos[a]
    if (!pa) return
    ;(graph[k] || []).forEach((raw) => {
      const b = Number(raw)
      const pb = pos[b]
      if (!pb || b === a) return
      const ek = a < b ? a + '-' + b : b + '-' + a
      if (drawn.has(ek)) return
      drawn.add(ek)
      const geom = `x1="${pa.x.toFixed(1)}" y1="${pa.y.toFixed(1)}" x2="${pb.x.toFixed(1)}" y2="${pb.y.toFixed(1)}"`
      svg.push(`<line ${geom} stroke="${INK}" stroke-width="15" stroke-linecap="round"/>`)
      svg.push(`<line ${geom} stroke="${PAPER}" stroke-width="7" stroke-linecap="round"/>`)
    })
  })

  const candSet = new Set(cands)
  cands.forEach((nodeId) => {
    const p = P(nodeId)
    if (!p) return
    svg.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="32" fill="${PINK}" fill-opacity=".16"/>`)
  })

  // 选中卡 / 技能后的合法目标格：青色虚线圈，告诉玩家「点这里才对」
  const validSet = new Set(valid)
  valid.forEach((nodeId) => {
    const p = P(nodeId)
    if (!p) return
    svg.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="30" fill="${TEAL}" fill-opacity=".14" stroke="${TEAL}" stroke-width="3" stroke-dasharray="4 4"/>`)
  })

  // 已选地块：黄色双环，和可移动的粉色脉冲圈区分开
  const pickSet = new Set(picks)
  picks.forEach((nodeId) => {
    const p = P(nodeId)
    if (!p) return
    svg.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="33" fill="${YELLOW}" fill-opacity=".22" stroke="${YELLOW}" stroke-width="3" stroke-dasharray="5 4"/>`)
  })

  lands.forEach((land) => {
    const p = P(land.nodeId)
    if (!p) return
    const isMine = me && me.nodeId === land.nodeId
    const cand = candSet.has(land.nodeId)
    const picked = pickSet.has(land.nodeId)
    const ok = validSet.has(land.nodeId)
    const cls = 'node' + (cand ? ' cand' : '') + (isMine ? ' me' : '') + (picked ? ' picked' : '') + (ok ? ' valid' : '')
    svg.push(`<g class="${cls}" data-node="${land.nodeId}">`)
    svg.push(`<title>${esc(landNameOf(land.landType))}（类型 ${land.landType}）· 节点 ${land.nodeId}` +
      `${land.isCloudPoint ? ' · 云' : ''}${land.isRemote ? ' · 远端' : ''}` +
      `${ok ? ' · 可选为目标' : ''}${picked ? ' · 已选为目标地块' : ''}</title>`)
    if (cand) svg.push(`<circle class="halo" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="29"/>`)
    svg.push(`<circle class="core" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="17" fill="${landFill(land.landType, land.isCloudPoint)}" stroke="${INK}" stroke-width="3.5"/>`)
    svg.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="9" fill="#fff" fill-opacity=".28"/>`)
    svg.push('</g>')
    const lblCls = layout.real ? 'node-label tiny' : 'node-label'
    svg.push(`<text class="${lblCls}" x="${p.x.toFixed(1)}" y="${(p.y + (layout.real ? 29 : 38)).toFixed(1)}">${land.nodeId}</text>`)
  })

  // 怪物：Room.monsters 里有 nodeId，画成红圈 + 名字 + 血条；
  // 整个 <g> 可点（GameBoard 用事件代理把 data-node 转成目标 id），
  // 出牌窗口里选中后外圈套一道黄色虚线环（和已选地块同一套颜色）
  const unitPickSet = new Set(unitPicks)
  ;(g.monsters || []).forEach((m) => {
    const p = P(Number(m.nodeId))
    if (!p) return
    const name = String(m.name || m.nick || m.heroName || '怪物')
    const hp = Number(m.hp ?? 0)
    const maxHp = Number(m.maxHp ?? 0)
    const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0
    const picked = unitPickSet.has(Number(m.id))
    const tip = name + (m.title ? '（' + m.title + '）' : '') +
      ' · HP ' + hp + (maxHp ? '/' + maxHp : '') +
      ' · 节点 ' + m.nodeId + ' · #' + m.id + (picked ? '（已选为目标）' : '（点一下选中为目标）')
    svg.push(`<g class="monster${picked ? ' picked' : ''}" data-unit="${m.id}" data-node="${m.nodeId}">`)
    svg.push(`<title>${esc(tip)}</title>`)
    svg.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="20" fill="#ef4b6b" fill-opacity=".2" stroke="${INK}" stroke-width="3" stroke-dasharray="4 3"/>`)
    svg.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="9" fill="#ef4b6b" stroke="${INK}" stroke-width="2"/>`)
    if (maxHp > 0) {
      svg.push(`<rect x="${(p.x - 18).toFixed(1)}" y="${(p.y + 24).toFixed(1)}" width="36" height="6" rx="3" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/>`)
      svg.push(`<rect x="${(p.x - 18).toFixed(1)}" y="${(p.y + 24).toFixed(1)}" width="${(36 * ratio).toFixed(1)}" height="6" rx="3" fill="#ef4b6b"/>`)
    }
    svg.push(`<text class="node-label" x="${p.x.toFixed(1)}" y="${(p.y - 27).toFixed(1)}" fill="#c22b2b" font-weight="800">${esc(name.slice(0, 4))}</text>`)
    if (picked) svg.push(`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="26" fill="none" stroke="${YELLOW}" stroke-width="3.5" stroke-dasharray="5 3"/>`)
    svg.push('</g>')
  })

  // 玩家棋子：英雄立绘裁成圆头像，同格自动错开。
  // 立绘是全身像（320×404），按 78×98 铺开后圆窗只露头顶那一段；
  // 外层先垫一块 paper 圆盘，头像再小也不会和底色混在一起。
  const byNode: Record<number, typeof g.players> = {}
  ;(g.players || []).forEach((p) => {
    const node = Number(p.nodeId)
    if (!pos[node]) return
    ;(byNode[node] = byNode[node] || []).push(p)
  })
  Object.entries(byNode).forEach(([nodeId, list]) => {
    const base = pos[Number(nodeId)]
    const spread = list.length > 1 ? 30 : 0
    list.forEach((p, idx) => {
      const cx = base.x + (idx - (list.length - 1) / 2) * spread
      const cy = base.y - 21
      const color = playerColor(g, p.id)
      const art = heroArt(p.heroId)
      const ring = p.isSelf ? YELLOW : color
      const ringW = p.isSelf ? 4 : 3
      const picked = unitPickSet.has(Number(p.id))
      svg.push(`<g class="p-token${picked ? ' picked' : ''}" data-player="${p.id}" data-node="${p.nodeId}">`)
      svg.push(`<title>${esc(p.nick)}${p.isSelf ? '（我）' : ''} · HP ${p.hp} · 节点 ${p.nodeId}` +
        (picked ? '（已选为目标）' : '（点一下选中为目标）') + '</title>')
      // 底座：纸色圆盘 + ink 边，保证头像在花花绿绿的地块上也看得清
      svg.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="22" fill="${PAPER}" stroke="${INK}" stroke-width="3"/>`)
      if (art) {
        const clip = 'tk' + p.id
        svg.push(`<clipPath id="${clip}"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="18"/></clipPath>`)
        svg.push(`<image href="${art}" x="${(cx - 47).toFixed(1)}" y="${(cy - 18).toFixed(1)}" width="94" height="118" preserveAspectRatio="none" clip-path="url(#${clip})"/>`)
      } else {
        svg.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="18" fill="${color}"/>`)
        svg.push(`<text class="token-text" x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}">${esc(String(p.nick || '?').slice(0, 1))}</text>`)
      }
      svg.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="18" fill="none" stroke="${ring}" stroke-width="${ringW}"/>`)
      if (picked) svg.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="26" fill="none" stroke="${YELLOW}" stroke-width="4" stroke-dasharray="5 3"/>`)
      svg.push('</g>')
    })
  })

  return svg.join('')
}
