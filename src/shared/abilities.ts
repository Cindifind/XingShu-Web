import type {
  AbilitiesResponse,
  AbilityCondition,
  AbilityNodeRule,
  AbilityPresenceRule,
  AbilityUnitRule,
  GamePlayerSnapshot,
  GameSnapshot,
  HeroCatalogEntry,
  HeroSkillInfo,
  UnitRelation,
} from './api';

/**
 * 卡牌 / 技能的释放条件与移动候选（从旧 Vue 版 domain/abilityRules.ts + board.ts 移植）。
 *
 * <p>原版直接读全局 store 的 game / targets；这里全部改成显式参数，
 * 因为 React 页面不允许有第二份「全局 game」。
 *
 * <p>三件事分开算，互不覆盖：
 *  · 距离 —— 地图邻接表上的 BFS 最短步数，从自己所在格起算；range=null 表示不限；
 *  · 单位 —— 需要几个、什么关系（PVE 里 hostile=怪物，ally=其他玩家，player=任意玩家）；
 *  · 地块 —— 需要几个、什么地块（buildable 只留带建筑槽位的地块）。
 *
 * <p>地图没匹配上（mapGraph 为空）时距离无法计算，此时不按距离拦截，
 * 交给服务端判定 —— 否则网页会整片灰掉，一步都走不了。
 */

/** 目标单位（玩家 / 怪物统一成这一种，选目标时只看这个） */
export interface TargetUnit {
  id: number;
  name: string;
  nodeId?: number;
  isSelf: boolean;
  monster: boolean;
  dead: boolean;
}

/** 快照是不是 PVE：模式表的 kind 是唯一权威，未知时退回「有没有怪物」 */
export function isPveMode(
  game: GameSnapshot | null | undefined,
  modes: Array<{ id: number; kind?: string }> | null | undefined,
): boolean {
  if (!game) return false;
  const mode = Number(game.mode) || 0;
  const spec = mode ? (modes || []).find((m) => Number(m.id) === mode) : null;
  if (spec) return String(spec.kind || '').toLowerCase() === 'pve';
  return Array.isArray(game.monsters) && game.monsters.length > 0;
}

/** 场上所有可选单位：玩家 + 怪物，去重（怪物也可能占玩家位） */
export function targetUnits(game: GameSnapshot | null | undefined): TargetUnit[] {
  if (!game) return [];
  const out: TargetUnit[] = [];
  const seen = new Set<number>();
  for (const p of game.players || []) {
    const id = Number(p.id);
    if (!Number.isFinite(id) || !id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: p.heroName || p.nick || `玩家 #${id}`,
      nodeId: typeof p.nodeId === 'number' ? p.nodeId : undefined,
      isSelf: Boolean(p.isSelf),
      monster: false,
      dead: typeof p.hp === 'number' && p.hp <= 0,
    });
  }
  for (const m of game.monsters || []) {
    const id = Number(m.id);
    if (!Number.isFinite(id) || !id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: m.name || m.heroName || `怪物 #${id}`,
      nodeId: typeof m.nodeId === 'number' ? m.nodeId : undefined,
      isSelf: false,
      monster: true,
      dead: typeof m.hp === 'number' && m.hp <= 0,
    });
  }
  return out;
}

/** 沿地图邻接表的 BFS 最短步数（从 from 起算，含 0） */
export function bfsDistances(game: GameSnapshot, from: number): Map<number, number> {
  const dist = new Map<number, number>();
  if (!Number.isFinite(from)) return dist;
  const graph = game.mapGraph || {};
  dist.set(from, 0);
  const queue: number[] = [from];
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    const d = dist.get(cur) || 0;
    for (const raw of graph[String(cur)] || []) {
      const n = Number(raw);
      if (!Number.isFinite(n) || dist.has(n)) continue;
      dist.set(n, d + 1);
      queue.push(n);
    }
  }
  return dist;
}

/** 当前快照下「从我脚下出发」的距离表 */
export function distanceFromMe(
  game: GameSnapshot,
  myPlayerId: number,
): Map<number, number> {
  const me = myPlayerId || (game.players || []).find((p) => p.isSelf)?.id || 0;
  const from = Number((game.players || []).find((p) => Number(p.id) === Number(me))?.nodeId ?? 0);
  return bfsDistances(game, from);
}

/** 距离是否在范围内；图上算不出来时放行，交给服务端 */
export function withinRange(
  nodeId: unknown,
  range: number | null,
  dist: Map<number, number>,
): boolean {
  if (range == null) return true;
  const n = Number(nodeId);
  if (!Number.isFinite(n)) return true;
  if (dist.size <= 1) return true;
  const d = dist.get(n);
  if (d == null) return true;
  return d <= range;
}

/**
 * 单位是否符合关系口径。
 *
 * <p>hostile 在两种模式里指向不同目标：PVE 只有怪物是敌人（玩家都是队友）；
 * PVP 没有怪物，其他玩家都是对手。只认 monster 会让「远程挑战敌方角色」
 * 在 PVP 里永远选不到目标。
 */
export function relationMatches(
  rel: UnitRelation | undefined,
  u: TargetUnit,
  pve: boolean,
): boolean {
  switch (rel) {
    case 'self':
      return u.isSelf;
    case 'ally':
      return !u.monster && !u.isSelf;
    case 'player':
      return !u.monster;
    case 'hostile':
      return u.monster || (!u.isSelf && !pve);
    case 'monster':
      return u.monster;
    case 'any':
      return true;
    default:
      return true;
  }
}

export function relationName(rel: UnitRelation | undefined, pve: boolean): string {
  switch (rel) {
    case 'self':
      return '自己';
    case 'ally':
      return '其他玩家';
    case 'player':
      return '玩家';
    case 'hostile':
      return pve ? '怪物' : '敌方角色';
    case 'monster':
      return '怪物';
    case 'any':
      return '单位';
    default:
      return '单位';
  }
}

function countText(min: number, max: number | null): string {
  if (max == null) return `至少 ${min} 个`;
  if (min === max) return `${min} 个`;
  return `${min}-${max} 个`;
}

export function remoteChallenge(id?:number){
  return id===12001 || id===12002 || id===12003;
}

// LandLogic.GetVailPursuitMonster and Skill_12002 share the same exclusions.
export function pursuitTargets(game:GameSnapshot,myId:number,monsters:boolean,remote=false){
  const me=game.players.find(p=>p.id===myId);
  if(!me)return [];
  const distances=remote && !monsters?distanceFromMe(game,myId):null;
  return (monsters?(game.monsters??[]):game.players).filter(p=>{
    if(!p.id || p.id===myId || (p.hp??0)<=0 || p.nodeId==null)return false;
    if(me.teamId!=null && p.teamId===me.teamId)return false;
    const land=game.lands?.find(n=>(n.nodeId??n.node_id??n.id)===p.nodeId);
    if((land?.landType??land?.type??game.mapNodes?.[p.nodeId]?.type)===13)return false;
    if(distances){
      // Skill_12001 excludes the first six steps and buff 1030101.
      if(Object.values(p.buffs??{}).some(b=>b.buffId===1030101))return false;
      const steps=distances.get(p.nodeId);
      return steps==null || steps>6;
    }
    return !p.notSelect;
  });
}

/** 当前可以作为卡牌或技能目标的单位。 */
export function unitCandidates(
  ab: AbilityCondition | null,
  game: GameSnapshot,
  pve: boolean,
  myPlayerId: number,
): TargetUnit[] {
  if (!ab || !ab.units || ab.units.max === 0) return [];
  if(ab.kind==='skill' && remoteChallenge(ab.id)){
    const ids=new Set(pursuitTargets(game,myPlayerId,ab.id!==12001,true).map(p=>p.id));
    return targetUnits(game).filter(u=>ids.has(u.id));
  }
  const dist = distanceFromMe(game, myPlayerId);
  return targetUnits(game).filter((u) => {
    if (u.dead) return false;
    if (!relationMatches(ab.units?.relation, u, pve)) return false;
    return withinRange(u.nodeId, ab.range, dist);
  });
}

/**
 * 某地块上的可建造槽位 id（地图资源 LandBuildingPlants.Id）。
 *
 * <p>UseEffectCardC2S.TargetBuildingGuids 要填这串 id，**不是 nodeId**：
 * Map_024（森秋幻境）里节点 49 的槽位是 15，按 nodeId 填服务端回 11032。
 */
export function buildSlots(game: GameSnapshot, nodeId: number): number[] {
  const info = (game.mapNodes || {})[String(nodeId)];
  return info && Array.isArray(info.buildings) ? info.buildings : [];
}

/** 当前地图有没有建筑槽位数据（只有森秋幻境这类支持建造的图才有） */
export function hasBuildSlots(game: GameSnapshot): boolean {
  const nodes = game.mapNodes || {};
  return Object.keys(nodes).some((k) => (nodes[k].buildings || []).length > 0);
}

/** 当前有哪些地块可以作为目标（已过距离；buildable 只留带建筑槽位的地块） */
export function nodeCandidates(
  ab: AbilityCondition | null,
  game: GameSnapshot,
  myPlayerId: number,
): number[] {
  if (!ab || !ab.nodes) return [];
  const dist = distanceFromMe(game, myPlayerId);
  const ids = (game.lands || [])
    .map((l) => Number(l.nodeId))
    .filter((id) => withinRange(id, ab.range, dist));
  const rule: AbilityNodeRule = ab.nodes;
  if (rule.land !== 'buildable' || !hasBuildSlots(game)) return ids;
  return ids.filter((id) => buildSlots(game, id).length > 0);
}

/** 高亮用：候选地块 + 候选单位所在格 */
export function aimNodeIds(
  ab: AbilityCondition | null,
  game: GameSnapshot,
  pve: boolean,
  myPlayerId: number,
): number[] {
  if (!ab || ab.use !== 'normal') return [];
  const out = new Set<number>();
  nodeCandidates(ab, game, myPlayerId).forEach((n) => out.add(n));
  unitCandidates(ab, game, pve, myPlayerId).forEach((u) => {
    const n = Number(u.nodeId);
    if (Number.isFinite(n)) out.add(n);
  });
  return [...out];
}

/** 释放前提：范围内是否有足够的对应单位（不消耗目标） */
export function presenceOk(
  p: AbilityPresenceRule,
  game: GameSnapshot,
  pve: boolean,
  myPlayerId: number,
): boolean {
  const dist = distanceFromMe(game, myPlayerId);
  const need = Math.max(1, Number(p.min) || 1);
  const hit = targetUnits(game).filter((u) => {
    if (u.dead) return false;
    if (!relationMatches(p.relation, u, pve)) return false;
    return withinRange(u.nodeId, p.range, dist);
  });
  return hit.length >= need;
}

export interface AbilityCheck {
  ok: boolean;
  reason: string;
}

/** 「这张卡 / 这个技能现在能不能用」的轻量判断（不看目标，只看用法）。空串 = 可以用。 */
export function abilityUseError(ab: AbilityCondition | null, pve: boolean): string {
  if (!ab) return '';
  if (ab.pve === 'ignore' && pve) return 'PVP 专用，PVE 中不可用';
  switch (ab.use) {
    case 'battle':
      return '战斗牌只能在战斗出牌窗口使用';
    case 'counter':
      return '反制牌只能在被效果牌指定时使用';
    case 'unusable':
      return '这张牌不能被使用';
    case 'auto':
      return '获取后自动释放，无需操作';
    case 'passive':
      return '被动技能不能主动释放';
    default:
      return '';
  }
}

function targetWhy(ab: AbilityCondition, u: TargetUnit, pve: boolean): string {
  if (u.dead) return '已经倒下';
  if (ab.units && !relationMatches(ab.units.relation, u, pve)) {
    return `不是${relationName(ab.units.relation, pve)}`;
  }
  if (ab.range != null) return `超出 ${ab.range} 格距离`;
  return '不符合条件';
}

/**
 * 点某个单位能不能把它收进目标。返回空串 = 可以选；否则是给玩家看的原因。
 *
 * <p>没选中卡 / 技能时不拦（待处理协议选目标也走同一套单位选择）。
 */
export function unitPickError(
  ab: AbilityCondition | null,
  u: TargetUnit,
  game: GameSnapshot,
  pve: boolean,
  myPlayerId: number,
): string {
  if (!ab) return '';
  const why = abilityUseError(ab, pve);
  if (why) return `${ab.name}：${why}`;
  if (!ab.units || ab.units.max === 0) return `${ab.name}：不需要选单位，直接选地块或按「打出」`;
  if (u.dead) return `${ab.name}：${u.name} 已经倒下`;
  if (!relationMatches(ab.units.relation, u, pve)) {
    return `${ab.name}：${u.name} 不是${relationName(ab.units.relation, pve)}`;
  }
  if (!withinRange(u.nodeId, ab.range, distanceFromMe(game, myPlayerId))) {
    return `${ab.name}：${u.name} 超出 ${ab.range} 格距离`;
  }
  return '';
}

export interface AbilitySelection {
  targets: number[];
  targetNodes: number[];
}

/**
 * 发送前的完整校验：用法 + 单位（数量 / 关系 / 距离）+ 地块（数量 / 距离）+ 释放前提。
 *
 * <p>不需要单位目标的卡选了单位不报错（发送时会被 resolveTargets 过滤掉），
 * 但需要单位时选了一个关系不符 / 超距的目标会明确拒绝并说明原因。
 */
export function abilityCheck(
  ab: AbilityCondition | null,
  game: GameSnapshot,
  pve: boolean,
  myPlayerId: number,
  picked: AbilitySelection,
): AbilityCheck {
  if (!ab) return { ok: true, reason: '' };

  const why = abilityUseError(ab, pve);
  if (why) return { ok: false, reason: `${ab.name}：${why}` };

  const dist = distanceFromMe(game, myPlayerId);
  const units = targetUnits(game);
  const pickedUnits = picked.targets
    .map((id) => units.find((u) => u.id === id))
    .filter((u): u is TargetUnit => !!u);
  const pickedNodes = picked.targetNodes.slice();

  const rule: AbilityUnitRule | null = ab.units;
  if (rule && rule.max !== 0) {
    if (pickedUnits.length < rule.min) {
      return {
        ok: false,
        reason: `${ab.name}：还需要选 ${rule.min - pickedUnits.length} 个${relationName(rule.relation, pve)}`,
      };
    }
    if (rule.max != null && pickedUnits.length > rule.max) {
      return { ok: false, reason: `${ab.name}：最多选 ${rule.max} 个${relationName(rule.relation, pve)}` };
    }
    if(ab.kind==='skill' && remoteChallenge(ab.id)){
      const legal=unitCandidates(ab,game,pve,myPlayerId);
      if(picked.targets.length!==1 || !legal.some(u=>u.id===picked.targets[0]))
        return {ok:false,reason:'目标状态已变化，请重新选择'};
    }
    const bad = pickedUnits.find(
      (u) => !relationMatches(rule.relation, u, pve) || u.dead || !withinRange(u.nodeId, ab.range, dist),
    );
    if (bad) return { ok: false, reason: `${ab.name}：${bad.name} ${targetWhy(ab, bad, pve)}` };
    // requiresBuff（如需要【改造】）快照里看不到，交给服务端判定，不能因为看不见就拦死
  }

  if (ab.nodes) {
    if (pickedNodes.length < ab.nodes.min) {
      return { ok: false, reason: `${ab.name}：还需要选 ${ab.nodes.min - pickedNodes.length} 个地块` };
    }
    if (ab.nodes.max != null && pickedNodes.length > ab.nodes.max) {
      return { ok: false, reason: `${ab.name}：最多选 ${ab.nodes.max} 个地块` };
    }
    const badNode = pickedNodes.find((id) => !withinRange(id, ab.range, dist));
    if (badNode != null) {
      const d = dist.get(badNode);
      return {
        ok: false,
        reason: `${ab.name}：地块 ${badNode} 超出 ${ab.range} 格${d == null ? '' : `（实际 ${d} 格）`}`,
      };
    }
    if (ab.nodes.land === 'buildable') {
      // 槽位数据在 mapNodes[nodeId].buildings 里；旧快照缺这份数据时直接说清楚，
      // 别再发 nodeId 去换一个 11032
      if (!hasBuildSlots(game)) {
        return { ok: false, reason: `${ab.name}：当前快照没有这张图的建筑槽位数据，先刷新页面` };
      }
      const noSlot = pickedNodes.find((id) => buildSlots(game, id).length === 0);
      if (noSlot != null) {
        return { ok: false, reason: `${ab.name}：地块 ${noSlot} 没有建筑槽位，只能放在可建造地块上` };
      }
    }
  }

  if (ab.presence && !presenceOk(ab.presence, game, pve, myPlayerId)) {
    return {
      ok: false,
      reason: `${ab.name}：需要 ${ab.presence.range} 格内有${relationName(ab.presence.relation, pve)}`,
    };
  }

  return { ok: true, reason: '' };
}

export interface ResolvedTargets {
  targetIds: number[];
  targetNodeIds: number[];
  targetBuildingGuids: number[];
}

/** 发送时整理目标：只带元数据认可的 targetIds / targetNodeIds / targetBuildingGuids */
export function resolveTargets(
  ab: AbilityCondition | null,
  game: GameSnapshot,
  pve: boolean,
  myPlayerId: number,
  picked: AbilitySelection,
): ResolvedTargets {
  if (!ab) {
    return { targetIds: picked.targets.slice(), targetNodeIds: picked.targetNodes.slice(), targetBuildingGuids: [] };
  }
  const dist = distanceFromMe(game, myPlayerId);
  const units = targetUnits(game);
  const rule = ab.units;
  const targetIds =
    rule && rule.max !== 0
      ? picked.targets.filter((id) => {
          const u = units.find((x) => x.id === id);
          return !!u && !u.dead && relationMatches(rule.relation, u, pve) && withinRange(u.nodeId, ab.range, dist);
        })
      : [];
  const targetNodeIds = ab.nodes ? picked.targetNodes.filter((id) => withinRange(id, ab.range, dist)) : [];
  // 建筑卡服务端还要一份 targetBuildingGuids：官方客户端把选中地块上的可建造槽位
  // 聚合后随包发出。槽位 id 来自地图资源，**不等于 nodeId**；拿不到槽位的老地图
  // 保留 nodeId 兜底（反正会被拒，至少错误码能看出卡在这一步）。
  const targetBuildingGuids =
    ab.nodes?.land === 'buildable'
      ? targetNodeIds.flatMap((id) => {
          const slots = buildSlots(game, id);
          return slots.length ? slots : [id];
        })
      : [];
  return { targetIds, targetNodeIds, targetBuildingGuids };
}

/** 条件摘要：显示在操作栏，让人知道为什么要选目标 / 为什么点不动 */
export function abilitySummary(ab: AbilityCondition, pve: boolean): string {
  const parts: string[] = [];
  switch (ab.use) {
    case 'battle':
      return '战斗牌 · 战斗出牌窗口使用';
    case 'counter':
      return '反制牌 · 被效果牌指定时使用';
    case 'auto':
      return '隐藏卡片 · 获取后自动释放';
    case 'unusable':
      return '不能使用';
    case 'passive':
      return '被动技能';
    default:
      break;
  }
  if (ab.pve === 'ignore') return 'PVP 专用 · PVE 忽略';
  parts.push(ab.range != null ? `距离 ≤ ${ab.range} 格` : '不限距离');
  if (ab.units && ab.units.max !== 0) {
    parts.push(`需要 ${countText(ab.units.min, ab.units.max)}${relationName(ab.units.relation, pve)}`);
    if (ab.units.requiresBuff) parts.push(`目标需有【${ab.units.requiresBuff}】`);
  }
  if (ab.nodes) {
    parts.push(
      `需要 ${countText(ab.nodes.min, ab.nodes.max)}地块${
        ab.nodes.land === 'buildable' ? '（仅可建造地块）' : ''
      }`,
    );
  }
  if (ab.presence) {
    parts.push(`${ab.presence.range} 格内需有${relationName(ab.presence.relation, pve)}`);
  }
  if (ab.extra === 'cardSelect' && ab.cardSelect) {
    parts.push(`选 ${countText(ab.cardSelect.min, ab.cardSelect.max)}手牌`);
  } else if (ab.extra === 'dice') {
    parts.push('需选点数');
  } else if (ab.extra === 'direction') {
    parts.push('需选方向');
  } else if (ab.extra === 'choice') {
    parts.push('需抉择');
  }
  if (ab.aoe) parts.push(`波及 ${ab.aoe.range} 格内${relationName(ab.aoe.relation, pve)}`);
  return parts.join(' · ');
}

/** MoveC2S selects a neighbor. Preset direction is reserved for ChoiceDirectionC2S. */
export function moveCandidates(
  game: GameSnapshot,
  me: GamePlayerSnapshot | null | undefined,
  srvDirection?: number | null,
  allowBack = false,
): number[] {
  // 服务端 direction 权威：0 也合法，用 != null 判断「有没有给」
  if (srvDirection != null) {
    const srv = Number(srvDirection);
    if (Number.isFinite(srv)) return [srv];
  }
  if (!me) return [];
  const out: number[] = [];
  const back = Number(me.backNodeId ?? -1);
  const here = Number(me.nodeId ?? 0);
  const push = (raw: unknown) => {
    if (raw == null || raw === '') return;
    const n = Number(raw);
    // nodeId=0 是合法出生点：不能拿 !n 判断；只排除脚下 / 来路 / 重复
    if (!Number.isFinite(n) || n === here || out.includes(n)) return;
    if (!allowBack && n === back) return;
    out.push(n);
  };
  const graph = game.mapGraph || {};
  let graphNexts = (graph[String(me.nodeId)] || []).map(Number);
  if (!graphNexts.length) {
    // 森秋幻境这类地图不导出 0 号出生点自己的邻接条目（只把 0 写在 1 / 37 的邻居里）：
    // 正查为空就反查一遍，否则走到出生点后一个候选都算不出来
    graphNexts = Object.keys(graph)
      .filter((from) => Number(from) !== here && (graph[from] || []).map(Number).includes(here))
      .map(Number);
  }
  const front = (me.frontNodeIds || []).map(Number);
  if (graphNexts.length) {
    // Spawn tiles can be one-way. Ignore hints about distant junctions.
    if (!allowBack) {
      front.filter(n => graphNexts.includes(n)).forEach(push);
      if (out.length) return out;
    }
    graphNexts.forEach(push);
    return out;
  }
  // 地图没匹配上（mapGraph 为空）：只能退回 frontNodeIds，总比空白好
  front.forEach(push);
  return out;
}

export interface HeroSkillSet {
  skills: HeroSkillInfo[];
  /** 当前模式下该发出去的主动技能 id（0 = 没有） */
  activeSkillId: number;
}

/**
 * 英雄在当前模式下可用的技能表。
 *
 * <p>PVP / PVE 是两套 id：南希露 120 的 PVP 是 12001、PVE 是 12002，潜能突破后
 * 12003。把 PVP 的 id 发进 PVE 房间会被服务端回 11065（RoomSkillUseNumErr）。
 *
 * <p>潜能是否突破看登录应答里的账号养成（快照 pveRoles）：里面出现该英雄的潜能 id
 * 才算突破；没拿到账号数据时退回运行时证据——skillCds 的键 / lastSkillId 里
 * 出现过潜能 id。
 */
export function skillSetOf(
  heroes: HeroCatalogEntry[] | null | undefined,
  game: GameSnapshot | null | undefined,
  heroId: number | undefined,
  pve: boolean,
  me: GamePlayerSnapshot | null | undefined,
): HeroSkillSet {
  const h = (heroes || []).find((x) => Number(x.id) === Number(heroId));
  if (!h) return { skills: [], activeSkillId: 0 };
  const pvp = h.skills || [];
  if (!pve) return { skills: pvp, activeSkillId: Number(h.activeSkillId || 0) };

  const base = h.pveSkills || [];
  const pot = h.pvePotentialSkills || [];
  if (!base.length && !pot.length) {
    // 两边同 id 的英雄（米米 108）：PVE 直接沿用 PVP 表
    return { skills: pvp, activeSkillId: Number(h.activeSkillId || 0) };
  }
  const roles = game?.pveRoles || {};
  const role = roles[String(h.id)];
  const hasRole = !!role;
  const talents = role && Array.isArray(role.talents) ? role.talents.map((t) => Number(t) || 0) : [];
  const potId = Number(h.pvePotentialId || 0) || 0;
  const seen = new Set<number>();
  Object.keys((me && me.skillCds) || {}).forEach((k) => seen.add(Number(k) || 0));
  if (me && me.lastSkillId) seen.add(Number(me.lastSkillId) || 0);
  // players[].pveTalentId 是服务端在选英雄时回显的「这个潜能正在生效」，比
  // roleCard.talents 更不容易被裁剪掉。只看 talents 会让潜能英雄一直按未突破
  // 显示 / 发送旧 id，服务端回 10013 / 11065。
  const echoed = potId > 0 && Number(me?.pveTalentId || 0) === potId;
  const unlocked =
    pot.length > 0 &&
    (echoed ||
      (hasRole && potId > 0 ? talents.includes(potId) : pot.some((s) => seen.has(Number(s.id)))));
  if (unlocked) {
    const kept = base.filter((b) => !pot.some((s) => !!s.name && s.name === b.name));
    return {
      skills: kept.concat(pot),
      activeSkillId: Number(h.pvePotentialActiveSkillId || 0) || Number(h.pveActiveSkillId || 0),
    };
  }
  return {
    skills: base,
    activeSkillId: Number(h.pveActiveSkillId || 0) || Number(h.activeSkillId || 0),
  };
}

/**
 * 卡牌的释放条件；表未加载 / 这张牌没配条件时返回 null（上层按「不拦截」处理）。
 */
export function abilityOfCard(
  abilities: AbilitiesResponse | null | undefined,
  cardId: number | undefined,
): AbilityCondition | null {
  const id = Number(cardId) || 0;
  if (!abilities || id <= 0) return null;
  return abilities.cards?.[String(id)] || null;
}

const skillTargetRelations: Partial<Record<number, UnitRelation>> = {
  11402: 'monster', 11403: 'monster', 12502: 'monster',
  12302: 'player', 30302: 'player', 30402: 'ally',
};

/** 技能的释放条件；表未加载 / 没配条件时返回 null */
export function abilityOfSkill(
  abilities: AbilitiesResponse | null | undefined,
  skillId: number | undefined,
): AbilityCondition | null {
  const id = Number(skillId) || 0;
  if (!abilities || id <= 0) return null;
  const skill = abilities.skills?.[String(id)];
  if (!skill) return null;
  // 客户端部分 PVE 技能重写了 SkillReleaseAction，条件表仍标为无目标。
  const relation = skillTargetRelations[id];
  if (relation && !skill.units?.max) {
    return { ...skill, use: 'normal', units: { min: 1, max: 1, relation } };
  }
  return skill;
}

/**
 * 技能剩余 CD：先看 Room.Hero.skillCds（技能 id → 回合数），
 * 没有再退回 HeroCdChangeS2C 推的单值 skillCd（只对当前主动技能有效）。
 */
export function skillLeftCd(
  me: GamePlayerSnapshot | null | undefined,
  skillId: number,
): number {
  if (!me) return 0;
  const cds = me.skillCds || {};
  let v = cds[String(skillId)];
  if (v == null) {
    v = Number(me.activeSkillId) === Number(skillId) ? Number(me.skillCd || 0) : 0;
  }
  return Number(v) || 0;
}
