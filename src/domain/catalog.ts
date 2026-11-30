import { api } from '../api'
import { game, store } from '../store'
import type { AbilityCondition, HeroInfo, HeroSkill, MapSpec, ModeSpec, RolePveInfo } from '../types'

/**
 * 客户端本地才有的静态表：模式 / 地图 / 英雄 / 技能 / 卡牌 / 筹码。
 *
 * <p>协议里手牌、商店、选卡、选筹码都只发 id，名字必须查这些表；
 * 表本身由网关从客户端资源导出，缺文件时是空表（页面降级显示 id）。
 */

async function ensureRoomMeta() {
  if (store.roomMeta || store.metaLoading) return
  store.metaLoading = true
  const r = await api<any>('/api/room-options')
  if (r && r.ok) store.roomMeta = r
  store.metaLoading = false
}

async function ensureHeroes() {
  if (store.heroData || store.heroesLoading) return
  store.heroesLoading = true
  const r = await api<any>('/api/heroes')
  if (r && r.ok) {
    store.heroData = r
    // 技能 id → 名字 / CD：释放技能只能看到 id 的话根本不知道点的是哪个技能
    const names: Record<string, string> = {}
    const cds: Record<string, number> = {}
    const heroes: Record<string, number> = {}
    ;(r.heroes || []).forEach((h: HeroInfo) => {
      // PVP / PVE / 潜能是三套技能 id（南希露 120：12001 / 12002 / 12003），
      // 每张表都得入名字与 CD 表，否则技能球只能显示「技能 #12002」
      ;[h.skills, h.pveSkills, h.pvePotentialSkills].forEach((list) => {
        ;(list || []).forEach((s: HeroSkill) => {
          names[String(s.id)] = s.name || ''
          cds[String(s.id)] = Number(s.cooldown) || 0
          heroes[String(s.id)] = h.id
        })
      })
    })
    // 服务端还给了平铺的 skillTable，以后表里有新技能也能直接用
    Object.entries(r.skillTable || {}).forEach(([sid, info]: [string, any]) => {
      if (info && info.name) names[sid] = info.name
      cds[sid] = Number((info && info.cooldown) || 0) || 0
      heroes[sid] = Number((info && info.heroId) || 0) || 0
    })
    store.skillNames = names
    store.skillCds = cds
    store.skillHero = heroes
  }
  store.heroesLoading = false
}

async function ensureCards() {
  if (store.cardTable || store.cardsLoading) return
  store.cardsLoading = true
  const r = await api<any>('/api/cards')
  if (r && r.ok) store.cardTable = r.cards || {}
  store.cardsLoading = false
}

async function ensureChips() {
  if (store.chipData || store.chipsLoading) return
  store.chipsLoading = true
  const r = await api<any>('/api/chips')
  if (r && r.ok) store.chipData = r
  store.chipsLoading = false
}

/** 释放条件表：选卡 / 选技能后高亮合法目标、发送前再校验一次 */
async function ensureAbilities() {
  if (store.abilityData || store.abilitiesLoading) return
  store.abilitiesLoading = true
  const r = await api<any>('/api/abilities')
  if (r && r.ok) store.abilityData = r
  store.abilitiesLoading = false
}

/** 首屏一次性把五张表拉齐（建房面板、选英雄、手牌、筹码、释放条件都要用） */
export async function ensureCatalogs() {
  await ensureRoomMeta()
  await ensureHeroes()
  await ensureCards()
  await ensureChips()
  await ensureAbilities()
}

// ------------------------------------------------------------------ 模式 / 地图

export function modeList(): ModeSpec[] {
  return store.roomMeta?.modes || []
}

export function modeById(modeId: number): ModeSpec | null {
  return modeList().find((m) => m.id === Number(modeId)) || null
}

export function modeMaps(modeId: number): MapSpec[] {
  return (store.roomMeta?.maps || []).filter((m) => m.mode === Number(modeId))
}

export function mapNameOf(mapId: number): string {
  const m = (store.roomMeta?.maps || []).find((x) => x.id === Number(mapId))
  return m ? m.name : ''
}

export function defaultMapOf(modeId: number): number {
  return Number((store.roomMeta?.defaultMap || {})[modeId] || 0)
}

// ------------------------------------------------------------------ 英雄 / 技能

export function heroNameOf(heroId?: number): string {
  if (!store.heroData || !heroId) return ''
  return (store.heroData.names || {})[String(heroId)] || ''
}

export function heroLabel(heroId?: number): string {
  if (!heroId) return '—'
  const n = heroNameOf(heroId)
  return n ? n + '（' + heroId + '）' : String(heroId)
}

export function heroById(heroId?: number): HeroInfo | null {
  if (!store.heroData || !heroId) return null
  return (store.heroData.heroes || []).find((x) => x.id === Number(heroId)) || null
}

/** 英雄的全部技能（PVP 主动 + 被动），id / 名字 / CD 上限都在英雄表里 */
export function heroSkillsOf(heroId?: number): HeroSkill[] {
  return (heroById(heroId)?.skills || []) as HeroSkill[]
}

/**
 * 快照是不是 PVE：模式表里的 kind 是唯一权威（4 合作挑战 / 12 畸变组件 / 13 角色试用 …）。
 *
 * <p>模式表还没拉下来时退回「有没有怪物」—— PVE 一定有怪物，PVP 里怪物只出现在特定事件。
 */
export function isPveSnapshot(g: { mode?: number; monsters?: unknown[] }): boolean {
  const mode = Number(g.mode) || 0
  const spec = mode ? modeById(mode) : null
  if (spec) return String(spec.kind || '').toLowerCase() === 'pve'
  return Array.isArray(g.monsters) && g.monsters.length > 0
}

/** 当前对局是不是 PVE（选技能表 / 翻译释放条件都用它） */
export function pveRoomNow(): boolean {
  return isPveSnapshot(game.value)
}

export interface HeroSkillSet {
  skills: HeroSkill[]
  /** 当前模式下该发出去的主动技能 id（0 = 没有） */
  activeSkillId: number
}

/**
 * 英雄在当前模式下可用的技能表。
 *
 * <p>PVP / PVE 是两套 id：南希露 120 的 PVP 是 12001、PVE 是 12002，潜能突破后
 * 12003。把 PVP 的 id 发进 PVE 房间会被服务端回 11065（RoomSkillUseNumErr）。
 *
 * <p>潜能是否突破看登录应答里的账号养成（快照 pveRoles，来源
 * ConnectS2C.player.roleCard.pveStrengthen.talent）：里面出现该英雄的潜能 id
 * （h.pvePotentialId，璐璐 11201）才算突破。PVE 强化到 6 级只是点潜能的前置门槛，
 * 不等于突破；纯被动的潜能突破了也不换主动技能（pvePotentialActiveSkillId 为 0）。
 * 没拿到账号数据时才退回运行时证据——SkillCds 的键 / lastSkillId 里出现过潜能 id
 * （第一次进 PVE 房间时这份证据还没产生，只能拿旧 id 撞 11065）。
 */
export function skillSetOf(heroId?: number, pve = false, me?: any): HeroSkillSet {
  const h = heroById(heroId)
  if (!h) return { skills: [], activeSkillId: 0 }
  const pvp = (h.skills || []) as HeroSkill[]
  if (!pve) return { skills: pvp, activeSkillId: Number(h.activeSkillId || 0) }
  const base = (h.pveSkills || []) as HeroSkill[]
  const pot = (h.pvePotentialSkills || []) as HeroSkill[]
  if (!base.length && !pot.length) {
    // 两边同 id 的英雄（米米 108）：PVE 直接沿用 PVP 表
    return { skills: pvp, activeSkillId: Number(h.activeSkillId || 0) }
  }
  const roles = game.value.pveRoles || {}
  const role = roles[String(h.id)] as RolePveInfo | undefined
  const hasRole = !!role
  const talents = role && Array.isArray(role.talents) ? role.talents.map((t) => Number(t) || 0) : []
  const potId = Number(h.pvePotentialId || 0) || 0
  const seen = new Set<number>()
  Object.keys((me && me.skillCds) || {}).forEach((k) => seen.add(Number(k) || 0))
  if (me && me.lastSkillId) seen.add(Number(me.lastSkillId) || 0)
  // 快照 players[].pveTalentId 是服务端在选英雄时回显的「这个潜能正在生效」，
  // 比 roleCard.talents 更不容易被裁剪掉（登录应答 / Room 里那份经常是空表）。
  // 只看 talents 会让南希露一直按未突破显示 / 发送 12002，服务端回 10013 / 11065。
  const echoed = potId > 0 && Number(me?.pveTalentId || 0) === potId
  const unlocked =
    pot.length > 0 &&
    (echoed ||
      (hasRole && potId > 0 ? talents.includes(potId) : pot.some((s) => seen.has(Number(s.id)))))
  if (unlocked) {
    const kept = base.filter((b) => !pot.some((s) => !!s.name && s.name === b.name))
    return {
      skills: kept.concat(pot),
      activeSkillId: Number(h.pvePotentialActiveSkillId || 0) || Number(h.pveActiveSkillId || 0),
    }
  }
  return {
    skills: base,
    activeSkillId: Number(h.pveActiveSkillId || 0) || Number(h.activeSkillId || 0),
  }
}

/** 英雄的主动技能 id（默认 PVP；PVE 房间要传 pve=true） */
export function activeSkillOf(heroId?: number, pve = false): number {
  if (pve) {
    const set = skillSetOf(heroId, true, (game.value.players || []).find((p) => p.isSelf))
    if (set.activeSkillId) return set.activeSkillId
  }
  const h = heroById(heroId)
  return Number(h?.activeSkillId || 0)
}

export function skillNameOf(skillId: number): string {
  return store.skillNames[String(skillId)] || ''
}

export function skillMaxCd(skillId: number): number {
  return Number(store.skillCds[String(skillId)] || 0) || 0
}

/**
 * 剩余 CD 优先级：Room.Hero.skillCds（Map<技能id, cd>）→ HeroCdChangeS2C 单值
 * （每个英雄只有一个 cooldown>0 的主动技能，服务端单值推送就是它）。
 */
export function skillLeftCd(me: any, skillId: number): number {
  if (!me) return 0
  const cds = me.skillCds || {}
  let v = cds[String(skillId)]
  if (v == null) {
    v = Number(me.activeSkillId) === Number(skillId) ? Number(me.skillCd || 0) : 0
  }
  return Number(v) || 0
}

// ------------------------------------------------------------------ 卡牌 / 筹码

export function cardNameOf(cardId?: number): string {
  if (!store.cardTable || !cardId) return ''
  const it = store.cardTable[String(cardId)]
  return (it && it.name) || ''
}

export function cardLabel(cardId?: number): string {
  const n = cardNameOf(cardId)
  return n ? (n + ' #' + cardId) : ('#' + cardId)
}

/** 卡牌类型：1=攻击 2=防御 3=效果（/api/cards 的 cardType）；表里没有 → 0 */
export function cardTypeOf(cardId?: number): number {
  if (!store.cardTable || !cardId) return 0
  const it = store.cardTable[String(cardId)]
  return Number((it && it.cardType) || 0) || 0
}

/** 攻击 / 防御 / 效果 … 的中文名（只用于界面标签） */
export function cardTypeName(cardType?: number): string {
  switch (Number(cardType) || 0) {
    case 1: return '攻击'
    case 2: return '防御'
    case 3: return '效果'
    default: return '其他'
  }
}

export function chipInfo(chipId: number): Record<string, any> | null {
  if (!store.chipData) return null
  return (store.chipData.chips || {})[String(chipId)] || null
}

export function chipLabel(chipId: number): string {
  const it = chipInfo(chipId)
  const n = (it && it.name) || ''
  const q = (it && it.qualityName) || ''
  const nm = n ? (n + (q ? '（' + q + '）' : '')) : ('筹码' + chipId)
  return nm + ' #' + chipId
}

/** 描述里带 Unity 富文本标记（[color=#94FF46]+1[/color]），原样显示会露出标签 */
export function chipDesc(chipId: number): string {
  const it = chipInfo(chipId)
  return String((it && it.desc) || '').replace(/\[\/?color[^\]]*\]/gi, '')
}

// ------------------------------------------------------------------ 释放条件

/** 卡牌的释放条件；表未加载 / 未配置时返回 null（不拦截） */
export function abilityOfCard(cardId?: number): AbilityCondition | null {
  if (!store.abilityData || !cardId) return null
  return (store.abilityData.cards || {})[String(cardId)] || null
}

/** 技能的释放条件；表未加载 / 未配置时返回 null */
export function abilityOfSkill(skillId?: number): AbilityCondition | null {
  if (!store.abilityData || !skillId) return null
  return (store.abilityData.skills || {})[String(skillId)] || null
}
