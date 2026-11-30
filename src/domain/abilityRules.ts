import type {
  AbilityCondition, AbilityPresenceRule, AbilityUnitRule, GameSnapshot, UnitRelation,
} from '../types'
import { game, store, targetUnits, type TargetUnitLite } from '../store'
import { isPveSnapshot } from './catalog'

/**
 * 技能 / 卡牌的释放条件判定（数据源：/api/abilities）。
 *
 * <p>三件事分开算，互不覆盖：
 *  · 距离 —— 地图邻接表上的 BFS 最短步数，从自己所在格起算；range=null 表示不限；
 *  · 单位 —— 需要几个、什么关系（PVE 里 hostile=怪物，ally=其他玩家，player=任意玩家）；
 *  · 地块 —— 需要几个、什么地块（buildable 快照判断不了，只提示服务端校验）。
 *
 * <p>释放前提（presence）不消耗目标，例如 30601 怪力投掷要求 3 格内有敌人，
 * 再单独选 5 格内的一个地块。
 *
 * <p>地图没匹配上（mapGraph 为空）时距离无法计算，此时不按距离拦截，
 * 交给服务端判定 —— 否则网页会整片灰掉，一步都走不了。
 */

/**
 * 快照是不是 PVE。
 *
 * <p>以前用一张写死的模式表（4/5/6/9/10），12 畸变组件、13 角色试用是 PVE
 * 却漏在外面；现在以 /api/room-options 下发的 kind 为准，模式未知时退回
 * 「有没有怪物」。见 catalog.isPveSnapshot。
 */
export function isPve(g: GameSnapshot): boolean {
  return isPveSnapshot(g)
}

/** 沿地图邻接表的 BFS 最短步数（从 from 起算，含 0） */
export function bfsDistances(g: GameSnapshot, from: number): Map<number, number> {
  const dist = new Map<number, number>()
  const graph = g.mapGraph || {}
  if (!Number.isFinite(from)) return dist
  dist.set(from, 0)
  const queue: number[] = [from]
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]
    const d = dist.get(cur) || 0
    const nexts = graph[String(cur)] || []
    for (const raw of nexts) {
      const n = Number(raw)
      if (!Number.isFinite(n) || dist.has(n)) continue
      dist.set(n, d + 1)
      queue.push(n)
    }
  }
  return dist
}

let distKey = ''
let distCache = new Map<number, number>()

/** 当前快照下「从我脚下出发」的距离表（按房间 / 地图 / 我的位置缓存） */
export function distanceFromMe(g: GameSnapshot): Map<number, number> {
  const me = (g.players || []).find((p) => p.isSelf)
  const from = Number(me?.nodeId ?? 0)
  const key = [g.roomId, g.mapKey, from, Object.keys(g.mapGraph || {}).length].join('|')
  if (key !== distKey) {
    distKey = key
    distCache = bfsDistances(g, from)
  }
  return distCache
}

/** 距离是否在范围内；图上算不出来（没匹配地图 / 孤立节点）时放行，交给服务端 */
export function withinRange(nodeId: unknown, range: number | null, dist: Map<number, number>): boolean {
  if (range == null) return true
  const n = Number(nodeId)
  if (!Number.isFinite(n)) return true
  if (dist.size <= 1) return true
  const d = dist.get(n)
  if (d == null) return true
  return d <= range
}

/** 单位是否符合关系口径 */
export function relationMatches(
  rel: UnitRelation | undefined,
  u: TargetUnitLite,
  g: GameSnapshot = game.value,
): boolean {
  switch (rel) {
    case 'self': return u.isSelf
    case 'ally': return !u.monster && !u.isSelf
    case 'player': return !u.monster
    // hostile 在两种模式里指向不同目标：PVE 只有怪物是敌人（玩家都是队友）；
    // PVP 没有怪物，其他玩家都是对手。只认 monster 会让南希露 12001「远程挑战一个
    // 敌方角色」在 PVP 里永远选不到目标、技能放不出来（点谁都是「不是敌对单位」）。
    case 'hostile': return u.monster || (!u.isSelf && !isPve(g))
    case 'monster': return u.monster
    case 'any': return true
    default: return true
  }
}

export function relationName(rel?: UnitRelation): string {
  switch (rel) {
    case 'self': return '自己'
    case 'ally': return '其他玩家'
    case 'player': return '玩家'
    case 'hostile': return isPve(game.value) ? '怪物' : '敌方角色'
    case 'monster': return '怪物'
    case 'any': return '单位'
    default: return '单位'
  }
}

function countText(min: number, max: number | null): string {
  if (max == null) return '至少 ' + min + ' 个'
  if (min === max) return String(min) + ' 个'
  return min + '-' + max + ' 个'
}

/** 当前有哪些单位可以作为这张卡 / 这个技能的目标（已过关系 + 距离） */
export function unitCandidates(ab: AbilityCondition | null, g: GameSnapshot = game.value): TargetUnitLite[] {
  if (!ab || !ab.units || ab.units.max === 0) return []
  const dist = distanceFromMe(g)
  return targetUnits(g).filter((u) => {
    if (u.dead) return false
    if (!relationMatches(ab.units?.relation, u, g)) return false
    return withinRange(u.nodeId, ab.range, dist)
  })
}

/**
 * 某地块上的可建造槽位 id（地图资源 LandBuildingPlants.Id）。
 *
 * <p>UseEffectCardC2S.TargetBuildingGuids 要填的是这串 id，**不是 nodeId**：
 * Map_024（森秋幻境 82017）里节点 49 的槽位是 15，按 nodeId 填服务端回 11032
 * RoomNotSpecifyLandType。数据来自 map-graphs：网关把 mapNodes[nodeId].buildings
 * 原样透传给前端。
 */
export function buildSlots(g: GameSnapshot, nodeId: number): number[] {
  const info = (g.mapNodes || {})[String(nodeId)]
  return (info && Array.isArray(info.buildings) ? info.buildings : []) as number[]
}

/** 当前地图有没有建筑槽位数据（只有森秋幻境这类支持建造的图才有） */
export function hasBuildSlots(g: GameSnapshot = game.value): boolean {
  const nodes = g.mapNodes || {}
  return Object.keys(nodes).some((k) => (nodes[k].buildings || []).length > 0)
}

/** 当前有哪些地块可以作为目标（已过距离；buildable 只留带建筑槽位的地块） */
export function nodeCandidates(ab: AbilityCondition | null, g: GameSnapshot = game.value): number[] {
  if (!ab || !ab.nodes) return []
  const dist = distanceFromMe(g)
  const ids = (g.lands || [])
    .map((l) => Number(l.nodeId))
    .filter((id) => withinRange(id, ab.range, dist))
  if (ab.nodes.land !== 'buildable' || !hasBuildSlots(g)) return ids
  // 建筑卡（21026-21031）：只有地图资源里挂了槽位的地块能建，
  // 否则服务端回 11032 / 11056
  return ids.filter((id) => buildSlots(g, id).length > 0)
}

/** 高亮用：候选地块 + 候选单位所在格 */
export function aimNodeIds(ab: AbilityCondition | null, g: GameSnapshot = game.value): number[] {
  if (!ab || ab.use !== 'normal') return []
  const out = new Set<number>()
  nodeCandidates(ab, g).forEach((n) => out.add(n))
  unitCandidates(ab, g).forEach((u) => {
    const n = Number(u.nodeId)
    if (Number.isFinite(n)) out.add(n)
  })
  return [...out]
}

/** 释放前提：范围内是否有足够的对应单位（不消耗目标） */
export function presenceOk(p: AbilityPresenceRule, g: GameSnapshot = game.value): boolean {
  const dist = distanceFromMe(g)
  const need = Math.max(1, Number(p.min) || 1)
  const hit = targetUnits(g).filter((u) => {
    if (u.dead) return false
    if (!relationMatches(p.relation, u, g)) return false
    return withinRange(u.nodeId, p.range, dist)
  })
  return hit.length >= need
}

export interface AbilityCheck {
  ok: boolean
  reason: string
}

/**
 * 「这张卡 / 这个技能现在能不能用」的轻量判断（不看目标，只看用法）。
 *
 * <p>手牌置灰、点卡提示、拖动拦截都用它；目标是否合法交给 abilityCheck。
 * 返回空串 = 可以用。
 */
export function abilityUseError(ab: AbilityCondition | null, g: GameSnapshot = game.value): string {
  if (!ab) return ''
  if (ab.pve === 'ignore' && isPve(g)) return 'PVP 专用，PVE 中不可用'
  switch (ab.use) {
    case 'battle': return '战斗牌只能在战斗出牌窗口使用'
    case 'counter': return '反制牌只能在被效果牌指定时使用'
    case 'unusable': return '这张牌不能被使用'
    case 'auto': return '获取后自动释放，无需操作'
    case 'passive': return '被动技能不能主动释放'
    default: return ''
  }
}

function targetWhy(ab: AbilityCondition, u: TargetUnitLite, g: GameSnapshot = game.value): string {
  if (u.dead) return '已经倒下'
  if (ab.units && !relationMatches(ab.units.relation, u, g)) {
    return '不是' + relationName(ab.units.relation)
  }
  if (ab.range != null) return '超出 ' + ab.range + ' 格距离'
  return '不符合条件'
}

/**
 * 点某个单位（左侧角色列表 / 棋盘落点）能不能把它收进目标。
 *
 * <p>返回空串 = 可以选；否则是直接给玩家看的原因。
 * 没选中卡 / 技能时不拦（转账、待处理协议选目标都走同一套单位选择）。
 */
export function unitPickError(ab: AbilityCondition | null, u: TargetUnitLite, g: GameSnapshot = game.value): string {
  if (!ab) return ''
  const why = abilityUseError(ab, g)
  if (why) return ab.name + '：' + why
  if (!ab.units || ab.units.max === 0) return ab.name + '：不需要选单位，直接选地块或按「打出」'
  if (u.dead) return ab.name + '：' + u.name + ' 已经倒下'
  if (!relationMatches(ab.units.relation, u, g)) {
    return ab.name + '：' + u.name + ' 不是' + relationName(ab.units.relation)
  }
  if (!withinRange(u.nodeId, ab.range, distanceFromMe(g))) {
    return ab.name + '：' + u.name + ' 超出 ' + ab.range + ' 格距离'
  }
  return ''
}

/**
 * 发送前的完整校验：用法 + 单位（数量/关系/距离）+ 地块（数量/距离）+ 释放前提。
 *
 * <p>不需要单位目标的卡选了单位不报错（发送时会被 resolveTargets 过滤掉），
 * 但需要单位时选了一个关系不符 / 超距的目标会明确拒绝并说明原因。
 */
export function abilityCheck(ab: AbilityCondition | null, g: GameSnapshot = game.value): AbilityCheck {
  if (!ab) return { ok: true, reason: '' }

  const why = abilityUseError(ab, g)
  if (why) return { ok: false, reason: ab.name + '：' + why }

  const dist = distanceFromMe(g)
  const units = targetUnits(g)
  const picked = store.targets
    .map((id) => units.find((u) => u.id === id))
    .filter((u): u is TargetUnitLite => !!u)
  const pickedNodes = store.targetNodes.slice()

  const rule: AbilityUnitRule | null = ab.units
  if (rule && rule.max !== 0) {
    if (picked.length < rule.min) {
      return {
        ok: false,
        reason: ab.name + '：还需要选 ' + (rule.min - picked.length) + ' 个' + relationName(rule.relation),
      }
    }
    if (rule.max != null && picked.length > rule.max) {
      return { ok: false, reason: ab.name + '：最多选 ' + rule.max + ' 个' + relationName(rule.relation) }
    }
    const bad = picked.find((u) => !relationMatches(rule.relation, u, g) || u.dead || !withinRange(u.nodeId, ab.range, dist))
    if (bad) {
      return { ok: false, reason: ab.name + '：' + bad.name + ' ' + targetWhy(ab, bad, g) }
    }
    // requiresBuff（如 21015 需要【改造】）快照里看不到 buff，无法前端校验，
    // 只在上方摘要里提醒，交给服务端判定，不能因为看不见就拦死。
  }

  if (ab.nodes) {
    if (pickedNodes.length < ab.nodes.min) {
      return { ok: false, reason: ab.name + '：还需要选 ' + (ab.nodes.min - pickedNodes.length) + ' 个地块' }
    }
    if (ab.nodes.max != null && pickedNodes.length > ab.nodes.max) {
      return { ok: false, reason: ab.name + '：最多选 ' + ab.nodes.max + ' 个地块' }
    }
    const badNode = pickedNodes.find((id) => !withinRange(id, ab.range, dist))
    if (badNode != null) {
      const d = dist.get(badNode)
      return {
        ok: false,
        reason: ab.name + '：地块 ' + badNode + ' 超出 ' + ab.range + ' 格' +
          (d == null ? '' : '（实际 ' + d + ' 格）'),
      }
    }
    if (ab.nodes.land === 'buildable') {
      // 槽位数据在 mapNodes[nodeId].buildings 里；页面是老快照 / 老构建时这份数据可能缺失，
      // 此时任何地块都发不出合法 guid，直接说清楚，别再发 nodeId 去换一个 11032。
      if (!hasBuildSlots(g)) {
        return {
          ok: false,
          reason: ab.name + '：当前快照没有这张图的建筑槽位数据，先刷新页面（还是旧的就去重启网关）',
        }
      }
      const noSlot = pickedNodes.find((id) => buildSlots(g, id).length === 0)
      if (noSlot != null) {
        return { ok: false, reason: ab.name + '：地块 ' + noSlot + ' 没有建筑槽位，只能放在可建造地块上' }
      }
    }
  }

  if (ab.presence && !presenceOk(ab.presence, g)) {
    return {
      ok: false,
      reason: ab.name + '：需要 ' + ab.presence.range + ' 格内有' + relationName(ab.presence.relation),
    }
  }

  return { ok: true, reason: '' }
}

/**
 * 发送时整理目标：只带元数据认可的 targetIds / targetNodeIds / targetBuildingGuids。
 *
 * <p>没有元数据的条目保持原样（兼容旧表 / 没导出的新卡）。
 */
export function resolveTargets(ab: AbilityCondition | null, g: GameSnapshot = game.value): {
  targetIds: number[]
  targetNodeIds: number[]
  targetBuildingGuids: number[]
} {
  if (!ab) {
    return {
      targetIds: store.targets.slice(),
      targetNodeIds: store.targetNodes.slice(),
      targetBuildingGuids: [],
    }
  }
  const dist = distanceFromMe(g)
  const units = targetUnits(g)
  const rule = ab.units
  const targetIds = rule && rule.max !== 0
    ? store.targets.filter((id) => {
      const u = units.find((x) => x.id === id)
      return !!u && !u.dead && relationMatches(rule.relation, u, g) && withinRange(u.nodeId, ab.range, dist)
    })
    : []
  const targetNodeIds = ab.nodes
    ? store.targetNodes.filter((id) => withinRange(id, ab.range, dist))
    : []
  // 建筑卡（21026-21031）服务端还要一份 targetBuildingGuids：官方客户端在
  // CardWindow.RefreshCardInfo_SelectLandBuilding 的确认回调里，用
  // LandBuildingManager.GetLandBuildingIds(landId) 把选中地块上的可建造槽位 id
  // 聚合后随包发出。槽位 id 来自地图资源（LandBuildingPlants.Id），**不等于 nodeId**
  // （Map_024 节点 49 的槽位是 15）——以前按 nodeId 填，服务端无法把它换算成
  // 地块类型，回 11032 RoomNotSpecifyLandType（早期同类请求回 11055 RoomNoChoiceLand）。
  // 拿不到槽位数据的旧地图保留 nodeId 兜底（反正会被拒，至少错误码能看出是卡在这一步）。
  const targetBuildingGuids = ab.nodes?.land === 'buildable'
    ? targetNodeIds.flatMap((id) => {
      const slots = buildSlots(g, id)
      return slots.length ? slots : [id]
    })
    : []
  return { targetIds, targetNodeIds, targetBuildingGuids }
}

/** 条件摘要：显示在底部操作栏，让人知道为什么要选目标 / 为什么点不动 */
export function abilitySummary(ab: AbilityCondition): string {
  const parts: string[] = []
  switch (ab.use) {
    case 'battle': return '战斗牌 · 战斗出牌窗口使用'
    case 'counter': return '反制牌 · 被效果牌指定时使用'
    case 'auto': return '隐藏卡片 · 获取后自动释放'
    case 'unusable': return '不能使用'
    case 'passive': return '被动技能'
    default: break
  }
  if (ab.pve === 'ignore') return 'PVP 专用 · PVE 忽略'
  if (ab.range != null) parts.push('距离 ≤ ' + ab.range + ' 格')
  else parts.push('不限距离')
  if (ab.units && ab.units.max !== 0) {
    parts.push('需要 ' + countText(ab.units.min, ab.units.max) + relationName(ab.units.relation))
    if (ab.units.requiresBuff) parts.push('目标需有【' + ab.units.requiresBuff + '】')
  }
  if (ab.nodes) {
    // buildable = 植物建筑卡（21026-21031，森秋幻境奖励）：只能落在带建筑槽位
    // （地图资源 LandBuilding_*）的地块上，前端按 mapNodes[nodeId].buildings 筛。
    parts.push('需要 ' + countText(ab.nodes.min, ab.nodes.max) + '地块'
      + (ab.nodes.land === 'buildable' ? '（仅可建造地块，地图上有槽位的格子）' : ''))
  }
  if (ab.presence) {
    parts.push(ab.presence.range + ' 格内需有' + relationName(ab.presence.relation))
  }
  if (ab.extra === 'cardSelect' && ab.cardSelect) {
    parts.push('选 ' + countText(ab.cardSelect.min, ab.cardSelect.max) + '手牌')
  } else if (ab.extra === 'dice') {
    parts.push('需选点数')
  } else if (ab.extra === 'direction') {
    parts.push('需选方向')
  } else if (ab.extra === 'choice') {
    parts.push('需抉择')
  }
  if (ab.aoe) parts.push('波及 ' + ab.aoe.range + ' 格内' + relationName(ab.aoe.relation))
  return parts.join(' · ')
}
