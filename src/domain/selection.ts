import { computed } from 'vue'
import { act, toast } from '../api'
import { game, mePlayer, myActions, store, targetUnits } from '../store'
import {
  abilityOfCard, abilityOfSkill, cardNameOf, cardTypeOf, isPveSnapshot, pveRoomNow,
  skillLeftCd, skillMaxCd, skillNameOf, skillSetOf,
} from './catalog'
import { abilityCheck, abilityUseError, resolveTargets } from './abilityRules'
import type { HandCard } from '../types'

/**
 * 底部操作栏的「选中」语义（对齐客户端）。
 *
 * <p>点手牌 / 技能圆只是**选中**，不发送；然后棋盘点单位、地块选目标；
 * 再点一次同一张（或按右下角主圆钮的「打出 / 释放」）才真正发 UseEffectCardC2S。
 * 卡片和技能互斥，同一时刻只有一张/一个在手上，避免「卡 + 技能」混淆。
 *
 * <p>为什么不是点一下就发：出牌要带目标，先发后选目标会必被服务端回 11019/11032；
 * 客户端也是「举起牌 → 指目标 → 确认」的节奏。
 */

/** 用牌 / 放技能窗口（UseEffectCardC2S 下发时才有） */
export const castWin = computed(
  () => myActions.value.find((a) => a.name === 'UseEffectCardC2S') || null,
)
/** 服务端本回合禁放技能（notUseSkill），不是“可以跳过”的开关 */
export const noSkill = computed(() => !!((castWin.value?.data || {}) as any).notUseSkill)

export interface SkillEntry {
  sid: number
  name: string
  /** CD 上限：0 = 被动，不能主动释放 */
  max: number
  left: number
  usable: boolean
  active: boolean
  why: string
}

/** 英雄技能表（主动 + 被动）：底部技能球和中间说明共用 */
export const skills = computed<SkillEntry[]>(() => {
  const me = mePlayer.value
  // PVE / PVP 是两套技能 id（南希露 120：12002 / 12001），拿错会被服务端回 11065
  const set = skillSetOf(me?.heroId, pveRoomNow(), me)
  const activeId = Number(me?.activeSkillId || 0) || set.activeSkillId
  return set.skills
    .map((s) => Number(s.id))
    .filter(Boolean)
    .map((sid) => {
      const max = skillMaxCd(sid)
      const left = skillLeftCd(me, sid)
      // 能不能放只看服务端窗口；CD 只用来显示（proto3 空 map 会省字段，本地值可能滞后）
      const usable = !!castWin.value && !noSkill.value && max > 0
      let why = '对已选目标释放（单位 targetIds + 地块 targetNodeIds）'
      if (!max) why = '被动技能，不能主动释放'
      else if (!castWin.value) why = '现在不是技能窗口：等服务端下发 UseEffectCardC2S'
      else if (noSkill.value) {
        why = '服务端下发的 notUseSkill=true：本回合禁放技能' +
          (left > 0 ? '（本地记录还剩 ' + left + ' 回合冷却）' : '')
      } else if (left > 0) why = '服务端说可以放（本地 CD 记录 ' + left + ' 可能滞后）'
      return { sid, name: skillNameOf(sid) || '技能 #' + sid, max, left, usable, active: activeId === sid, why }
    })
})

export const cards = computed<HandCard[]>(() => mePlayer.value?.cards || [])

// ------------------------------------------------------------------ 战斗出牌

/**
 * 战斗出牌窗口（BattleUseCardC2S 下发时才有）。
 *
 * <p>战斗不再弹窗：出牌改在底部扇形手牌里，把卡面拖到棋盘上松手即发 BattleUseCardC2S。
 * 底部只展示能打的那一类牌：攻击方只看攻击牌（cardType=1），防御方只看防御牌（cardType=2）。
 */
export const battleWin = computed(
  () => myActions.value.find((a) => a.name === 'BattleUseCardC2S') || null,
)

/** 我在本场战斗里的身份：attacker = 我打别人，defender = 我被攻击 */
export const battleSide = computed<'attacker' | 'defender' | ''>(() => {
  const bt = game.value.battle
  const me = Number(game.value.myPlayerId || 0)
  if (!bt || !me) return ''
  if (Number(bt.attacker?.playerId || 0) === me) return 'attacker'
  if (Number(bt.defender?.playerId || 0) === me) return 'defender'
  return ''
})

/** 本场战斗我是否已经出过牌（Battle.cardUseState[playerId]，BattleUseCardS2C 回包时置位） */
export const battleCardUsed = computed(() => {
  const bt = game.value.battle
  const me = Number(game.value.myPlayerId || 0)
  if (!bt || !me) return false
  return !!(bt.cardUseState || {})[String(me)]
})

/** 战斗手牌视图：有出牌窗口且我是交战方（出完牌也留着，锁定等「出牌完毕」） */
export const battleView = computed(() => !!battleWin.value && !!battleSide.value)

/** 当前战斗是不是 PVE：攻守双方都有资源点数，PVP 仍是一场一张 */
export const pveBattle = computed(() => isPveSnapshot(game.value))

/** 我在本场战斗里的那一份 BattleRole（attacker / defender） */
export const myBattleRole = computed<Record<string, any>>(() => {
  const bt = game.value.battle as any
  const me = Number(game.value.myPlayerId || 0)
  if (!bt || !me) return {}
  for (const side of ['attacker', 'defender']) {
    const role = bt[side]
    if (role && Number(role.playerId || 0) === me) return role
  }
  return {}
})

/** 我方英雄的 PVE 强化等级（只用于上限兜底，超过 3 级按 3 级算） */
function pveBattleLevel(): number {
  const heroId = String(Number(mePlayer.value?.heroId || 0))
  const roles = (game.value.pveRoles || {}) as Record<string, any>
  const lv = Number(roles[heroId]?.pveLevel || 0)
  return Number.isFinite(lv) ? Math.max(0, Math.min(3, lv)) : 0
}

/**
 * PVE 战斗资源上限：优先服务端 Battle.BattleRole.maxCost，没这个字段时按
 * 官方成长曲线兜底（0 级 3 点、1 级 4 点、2 级 5 点、3 级 6 点）。
 */
export const battlePointLimit = computed(() => {
  const max = Number(myBattleRole.value.maxCost || 0)
  return max > 0 ? max : 3 + pveBattleLevel()
})

/**
 * 我方本场战斗的剩余资源点数。
 *
 * <p>BattleRole.cost 是「剩余点数」而不是「已用点数」：实测开局 cost = maxCost = 3，
 * 每打出一张牌扣掉这张牌的 cost（《防御(中)》cost=1 → 3 变 2）。以前当成已用点数，
 * 刚进战斗就显示 0/3「点数已用完」。
 *
 * <p>cost 为 0 时 protobuf 会省掉这个字段，这时用 useCards 判断是不是真的用完了。
 */
export const battlePointLeft = computed(() => {
  const role = myBattleRole.value
  const limit = battlePointLimit.value
  const cost = Number(role.cost)
  if (role.cost != null && Number.isFinite(cost)) {
    return Math.max(0, Math.min(limit, cost))
  }
  const used = Array.isArray(role.useCards) ? role.useCards : []
  return used.length > 0 ? 0 : limit
})

/** 已用点数（只用于显示）：上限 - 剩余 */
export const battlePointSpent = computed(() =>
  Math.max(0, battlePointLimit.value - battlePointLeft.value))

/** 一张战斗牌的消耗：CardInfo.battleCost，卡表没这个字段时退回普通 cost */
export function battleCostOfCard(c: HandCard): number {
  const n = Number(c.battleCost ?? c.cost ?? 0)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** 剩余点数文案（PVP 返回空串） */
export const battlePointText = computed(() => (pveBattle.value
  ? '剩 ' + battlePointLeft.value + '/' + battlePointLimit.value + ' 点'
  : ''))

/** 现在还能打出一张战斗牌：PVE 看点数够不够，PVP 看本场是否已出过牌 */
export const canBattlePlay = computed(() => battleView.value
  && (pveBattle.value ? battlePointLeft.value > 0 : !battleCardUsed.value))

/** 战斗牌类型：攻击方 1、防御方 2 */
export const battleCardType = computed(() =>
  battleSide.value === 'attacker' ? 1 : battleSide.value === 'defender' ? 2 : 0)

/**
 * 战斗里能出的牌：攻击方只有攻击牌，防御方只有防御牌。
 *
 * <p>卡表没加载（所有手牌 cardType 都是 0）时不隐藏手牌，否则一张都打不出；
 * 正常加载后只展示对应类型。
 */
export const battleCards = computed<HandCard[]>(() => {
  const t = battleCardType.value
  if (!t) return []
  const all = cards.value
  const typed = all.filter((c) => cardTypeOf(c.cardId) === t)
  if (!typed.length && all.length && all.every((c) => !cardTypeOf(c.cardId))) return all
  return typed
})

/** 底部提示：现在该拖什么牌 / 还是该点「出牌完毕」 */
export function battleHint(): string {
  const side = battleSide.value
  if (!side) return ''
  const what = side === 'attacker' ? '攻击牌' : '防御牌'
  if (pveBattle.value) {
    if (battlePointLeft.value <= 0) return '本场战斗资源点数已用完：按右下角「出牌完毕」推进'
    return '战斗出牌（' + battlePointText.value + '）：把' + what + '拖到棋盘上松手；'
      + '点数没用完就能继续出，打完按右下角「出牌完毕」'
  }
  if (!canBattlePlay.value) return '本场已出过牌：按右下角「出牌完毕」推进战斗'
  return '战斗出牌：把' + what + '拖到棋盘上松手；也可以点选后按右下角「打出」'
}

/** 打出一张战斗牌（BattleUseCardC2S{cardUid}） */
export function playBattleCard(c: HandCard) {
  if (!battleView.value) { toast('现在不是战斗出牌窗口：等服务端下发 BattleUseCardC2S'); return }
  if (!canBattlePlay.value) {
    toast(pveBattle.value
      ? '本场战斗资源点数已用完：按「出牌完毕」推进'
      : '本场战斗你已经出过牌：按「出牌完毕」推进')
    return
  }
  if (!battleCards.value.some((x) => Number(x.uniqueId) === Number(c.uniqueId))) {
    toast(battleSide.value === 'attacker' ? '攻击时只能打攻击牌' : '被攻击时只能打防御牌')
    return
  }
  if (pveBattle.value) {
    const need = battleCostOfCard(c)
    if (need > battlePointLeft.value) {
      toast((cardNameOf(c.cardId) || '这张牌') + ' 要 ' + need + ' 点，本场只剩 '
        + battlePointLeft.value + ' 点')
      return
    }
  }
  act({ action: 'battleCard', cardUid: c.uniqueId })
  clearSelection()
}

/** 出牌完毕（CardUid=0）：一场战斗只收一张牌，出完或不打都要发 */
export function finishBattleCards() {
  if (!battleView.value) { toast('现在不是战斗出牌窗口'); return }
  act({ action: 'battleCard', cardUid: 0 })
  clearSelection()
}

/** 已选中的手牌（uniqueId 命中才返回） */
export const selectedCard = computed<HandCard | null>(
  () => cards.value.find((c) => c.uniqueId === store.selectedCardUid) || null,
)
/** 已选中的技能 */
export const selectedSkill = computed<SkillEntry | null>(
  () => skills.value.find((s) => s.sid === store.selectedSkillId) || null,
)

/** 当前选中项对应的释放条件（未选中 / 表未加载时 null） */
export const activeAbility = computed(() => {
  const c = selectedCard.value
  if (c && !battleView.value) return abilityOfCard(c.cardId)
  const s = selectedSkill.value
  if (s) return abilityOfSkill(s.sid)
  return null
})

/** 已选目标的名字（用于操作台摘要；找不到就回 #id） */
export const pickedUnitNames = computed(() => {
  const units = targetUnits(game.value)
  return store.targets.map((id) => {
    const u = units.find((x) => x.id === id)
    return u ? u.name + (u.monster ? '（怪）' : '') : '#' + id
  })
})

export function clearSelection() {
  store.selectedCardUid = 0
  store.selectedSkillId = 0
  store.targets = []
  store.targetNodes = []
}

/** 换选卡 / 技能时把上一张的目标清掉，避免把旧目标带到新卡上 */
function resetTargets() {
  store.targets = []
  store.targetNodes = []
}

/** 点手牌：没选 → 选中；已选同一张 → 直接释放；已选别的 → 换成这张 */
export function pickCard(c: HandCard) {
  if (battleView.value) {
    if (!canBattlePlay.value) {
      toast(pveBattle.value
        ? '本场战斗资源点数已用完：按「出牌完毕」推进'
        : '本场战斗你已经出过牌：按「出牌完毕」推进')
      return
    }
    if (!battleCards.value.some((x) => Number(x.uniqueId) === Number(c.uniqueId))) {
      toast(battleSide.value === 'attacker' ? '攻击时只能打攻击牌' : '被攻击时只能打防御牌')
      return
    }
    if (store.selectedCardUid === c.uniqueId) {
      playBattleCard(c)
      return
    }
    store.selectedSkillId = 0
    store.selectedCardUid = c.uniqueId
    return
  }
  if (!castWin.value) {
    toast('现在不是出牌窗口：等服务端下发 UseEffectCardC2S')
    return
  }
  const ab = abilityOfCard(c.cardId)
  const why = abilityUseError(ab)
  if (why) {
    toast((ab?.name || cardNameOf(c.cardId) || '这张牌') + '：' + why)
    return
  }
  if (store.selectedCardUid === c.uniqueId) {
    releaseSelected()
    return
  }
  store.selectedSkillId = 0
  store.selectedCardUid = c.uniqueId
  resetTargets()
}

/** 点技能球：没选 → 选中；已选同一个 → 释放；已选别的 → 换 */
export function pickSkill(s: SkillEntry) {
  if (!s.max) { toast(s.name + ' 是被动技能，不能主动释放'); return }
  if (!castWin.value) { toast(s.why); return }
  if (noSkill.value) { toast(s.why); return }
  const ab = abilityOfSkill(s.sid)
  const why = abilityUseError(ab)
  if (why) { toast(s.name + '：' + why); return }
  if (store.selectedSkillId === s.sid) {
    releaseSelected()
    return
  }
  store.selectedCardUid = 0
  store.selectedSkillId = s.sid
  resetTargets()
}

/**
 * 发出当前选中（卡或技能）。
 *
 * <p>三份目标都带上：单位 targetIds + 地块 targetNodeIds + 建筑槽位
 * targetBuildingGuids，读哪份由服务端决定，空数组不会序列化，
 * 不影响只吃单位的老卡。
 */
export function releaseSelected() {
  const c = selectedCard.value
  if (c) {
    // 战斗窗口里「打出」走 BattleUseCardC2S（一场只收一张牌，不带目标）
    if (battleView.value) { playBattleCard(c); return }
    const ab = abilityOfCard(c.cardId)
    const chk = abilityCheck(ab)
    if (!chk.ok) { toast(chk.reason); return }
    const t = resolveTargets(ab)
    act({
      action: 'useEffectCard',
      cardId: c.cardId,
      // cardUniqueIds 指定手牌里的哪一张（同名卡可能有多张）
      cardUniqueIds: [c.uniqueId],
      targetIds: t.targetIds,
      targetNodeIds: t.targetNodeIds,
      // 建筑卡的可建造槽位 id（普通卡是空数组，不序列化）
      targetBuildingGuids: t.targetBuildingGuids,
    })
    // 方向抉择 / 定向加速：下一次移动允许选来路
    if (ab?.directionBreakBacktrack) store.directionBreak = true
    clearSelection()
    return
  }
  const s = selectedSkill.value
  if (s) {
    const ab = abilityOfSkill(s.sid)
    const chk = abilityCheck(ab)
    if (!chk.ok) { toast(chk.reason); return }
    const t = resolveTargets(ab)
    act({
      action: 'useEffectCard',
      skillId: s.sid,
      useSkill: true,
      targetIds: t.targetIds,
      targetNodeIds: t.targetNodeIds,
      targetBuildingGuids: t.targetBuildingGuids,
    })
    clearSelection()
  }
}
