import type { GameSnapshot, PlayerInfo } from '../types'

export interface Pt { x: number; y: number }

export interface BoardLayout {
  pos: Record<number, Pt>
  real: boolean
}

/**
 * 棋盘坐标。
 *
 * <p>坐标来自网关 mapNodes（export_map_graph.py 从客户端 Map_* 资源导出的
 * Transform.m_LocalPosition）。以前没有坐标，只能按 lands 数组下标排一圈，
 * 于是节点数相同的两张图（Map_003 / Map_1001 都是 69 格）看起来一模一样。
 */
export function boardLayout(g: GameSnapshot): BoardLayout {
  const lands = g.lands || []
  const nodes = g.mapNodes || {}
  const pos: Record<number, Pt> = {}
  let hit = 0
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  lands.forEach((l) => {
    const n = nodes[String(l.nodeId)]
    if (!n || typeof n.x !== 'number' || typeof n.z !== 'number') return
    hit++
    minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x)
    minZ = Math.min(minZ, n.z); maxZ = Math.max(maxZ, n.z)
  })
  if (hit && hit >= Math.max(2, lands.length * 0.6)) {
    // 点位放大后留白也要跟着加，免得边缘节点被画布裁掉
    const pad = 74
    const spanX = Math.max(1, maxX - minX)
    const spanZ = Math.max(1, maxZ - minZ)
    const scale = Math.min((1000 - pad * 2) / spanX, (1000 - pad * 2) / spanZ)
    const offX = (1000 - spanX * scale) / 2
    const offY = (1000 - spanZ * scale) / 2
    lands.forEach((l) => {
      const n = nodes[String(l.nodeId)]
      if (!n || typeof n.x !== 'number' || typeof n.z !== 'number') return
      // Unity 的 z 是「前后」，翻成屏幕 y，方向才和游戏里一致
      pos[l.nodeId] = { x: offX + (n.x - minX) * scale, y: offY + (maxZ - n.z) * scale }
    })
    // 目录地图比真实地图少节点时（PVE 变体 / 云点 / 新版本格子），这些落点没有坐标，
    // 以前渲染层直接跳过，网页上就凭空少一个地块 —— 这里补兜底位置
    placeOrphans(g, pos)
    return { pos, real: true }
  }
  const n = Math.max(1, lands.length)
  const R = 400
  lands.forEach((l, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / n
    pos[l.nodeId] = { x: 500 + R * Math.cos(a), y: 500 + R * Math.sin(a) }
  })
  return { pos, real: false }
}

/**
 * 给没有目录坐标的落点补位置。
 *
 * <p>mapGraphs 是离线从客户端资源导出的，实测会比真实地图少节点（PVE 变体 / 云点 /
 * 版本更新的格子），而 matchMapGraph 只要命中率 ≥ 90% 就认这张图，于是这几个节点没有 x/z。
 * 以前渲染层拿到空位置直接跳过，网页上就凭空少一个地块。现在按邻接表（含反向边）
 * 找已有坐标的邻居：取均值再沿「地图中心 → 邻居」方向往外推一点，避免和邻居叠在一点上；
 * 连邻居都没有就沿外接圆摆一圈。至少保证「地块数」和服务器一致。
 */
function placeOrphans(g: GameSnapshot, pos: Record<number, Pt>) {
  const lands = g.lands || []
  const missing: number[] = []
  lands.forEach((l) => {
    const id = Number(l.nodeId)
    if (!pos[id] && !missing.includes(id)) missing.push(id)
  })
  if (!missing.length) return

  const graph = g.mapGraph || {}
  const back: Record<number, number[]> = {}
  Object.keys(graph).forEach((k) => {
    ;(graph[k] || []).forEach((raw) => {
      const b = Number(raw)
      ;(back[b] = back[b] || []).push(Number(k))
    })
  })

  const known = Object.keys(pos).map((k) => pos[Number(k)])
  let cx = 500
  let cy = 500
  let r = 430
  if (known.length) {
    let minX = Infinity; let maxX = -Infinity
    let minY = Infinity; let maxY = -Infinity
    known.forEach((p) => {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
    })
    cx = (minX + maxX) / 2
    cy = (minY + maxY) / 2
    r = Math.max(maxX - minX, maxY - minY) / 2 + 56
  }

  missing.forEach((id, i) => {
    const nei = [...(graph[String(id)] || []), ...(back[id] || [])]
      .map(Number)
      .map((n) => pos[n])
      .filter((p): p is Pt => !!p)
    let ax = 0
    let ay = 0
    if (nei.length) {
      nei.forEach((p) => { ax += p.x; ay += p.y })
      ax /= nei.length
      ay /= nei.length
    } else {
      const a = -Math.PI / 2 + i * 2 * Math.PI / missing.length
      ax = cx + r * Math.cos(a)
      ay = cy + r * Math.sin(a)
    }
    let dx = ax - cx
    let dy = ay - cy
    let d = Math.hypot(dx, dy)
    if (d < 1e-3) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / missing.length
      dx = Math.cos(a)
      dy = Math.sin(a)
      d = 1
    }
    pos[id] = { x: ax + (dx / d) * 58, y: ay + (dy / d) * 58 }
  })
}

/** 棋盘是否有真实坐标（决定中心面板要不要让路到左上角） */
export function hasRealLayout(g: GameSnapshot): boolean {
  const lands = g.lands || []
  if (!lands.length) return false
  const nodes = g.mapNodes || {}
  let hit = 0
  lands.forEach((l) => {
    const n = nodes[String(l.nodeId)]
    if (n && typeof n.x === 'number') hit++
  })
  return hit >= Math.max(2, lands.length * 0.6)
}

/**
 * 可移动的下一格。
 *
 * <p>服务端真实行为：**只在掷骰那一次事件给明确方向**，后续步因为规则是「不能走来路」
 * 就不再下发。所以来源优先级：
 * <ol>
 *   <li>{@code srvDirection} —— 待处理 MoveC2S / ChoiceDirectionC2S 模板的 data.direction
 *       （掷骰事件给的权威下一格，0 号出生点也合法）；</li>
 *   <li>{@code me.frontNodeIds} —— 它是「下一个岔路口的候选」，**不是相邻格**：
 *       只有确实在当前节点邻接表里、且不是来路时才能当可走方向（否则必回 11023）；</li>
 *   <li>后续步服务端不给（正常）：邻接表 − 来路 − 脚下。</li>
 * </ol>
 * <p>方向类卡牌（20011 方向抉择 / 20026 定向加速）生效期间传 allowBack=true：
 * 这两张牌写的是「自由选择移动方向」，可以原路返回，不再排除 backNodeId。
 */
export function moveCandidates(
  g: GameSnapshot,
  me: PlayerInfo | null | undefined,
  srvDirection?: number | null,
  allowBack = false,
): number[] {
  // 服务端 direction 权威：0 也合法，用 != null 判断「有没有给」
  if (srvDirection != null) {
    const srv = Number(srvDirection)
    if (Number.isFinite(srv)) return [srv]
  }
  if (!me) return []
  const out: number[] = []
  const back = Number(me.backNodeId ?? 0)
  const here = Number(me.nodeId ?? 0)
  const push = (id: any) => {
    if (id == null || id === '') return
    const n = Number(id)
    // nodeId=0 是合法出生点：不能拿 !n 判断；只排除脚下 / 来路 / 重复
    if (!Number.isFinite(n) || n === here || out.includes(n)) return
    if (!allowBack && n === back) return
    out.push(n)
  }
  const graph = g.mapGraph || {}
  let graphNexts = (graph[String(me.nodeId)] || []).map(Number)
  if (!graphNexts.length) {
    // 森秋幻境这类地图不导出 0 号出生点自己的邻接条目（只把 0 写在 1 / 37 的邻居里）：
    // 正查为空就反查一遍，否则走到出生点后一个候选都算不出来，粉色圈会直接消失
    graphNexts = Object.keys(graph)
      .filter((from) => Number(from) !== here && (graph[from] || []).map(Number).includes(here))
      .map(Number)
  }
  const front = (me.frontNodeIds || []).map(Number)
  if (graphNexts.length) {
    // frontNodeIds 是「下一个岔路口的候选」，不是相邻格：只有过邻接表校验才能发
    front.filter((n) => graphNexts.includes(n)).forEach(push)
    if (out.length) return out
    // 后续步服务端不给方向（不能走来路）：邻接表 − 来路 − 脚下
    graphNexts.forEach(push)
    return out
  }
  // 地图没匹配上（mapGraph 为空）：只能退回 frontNodeIds，总比空白好；
  // 以前兜底 here+1 是瞎猜，服务端必回 11023
  front.forEach(push)
  return out
}
