/**
 * 网关 /api/* 的响应类型。
 *
 * <p>字段名以 Java 端 GameSession.gameSnapshot() / S2CDispatcher.applyRoom() 实际下发的
 * 为准，刻意保持宽松（大量可选字段 + 索引签名）：服务端多推一个 key 时前端不该编译失败。
 */

export interface LogLine {
  seq?: number
  t?: string
  level?: string
  msg?: string
}

export interface HandCard {
  cardId: number
  uniqueId: number
  cost?: number
  /** 战斗出牌消耗（CardInfo.battleCost）：PVE 按资源点数扣，缺省时退回 cost */
  battleCost?: number
  temp?: boolean
  name?: string
  [k: string]: unknown
}

export interface PlayerInfo {
  id: number
  nick?: string
  slot?: number
  ready?: boolean
  isBot?: boolean
  isSelf?: boolean
  heroId?: number
  heroName?: string
  activeSkillId?: number
  /** 服务端实际接受过的技能 id（Room 重建时不丢）：潜能把 12002 换成 12003 只能靠它看出来 */
  lastSkillId?: number
  skillCds?: Record<string, number>
  skillCd?: number
  useSkillNum?: number
  nodeId?: number
  frontNodeIds?: number[]
  backNodeId?: number
  movePoint?: number
  gold?: number
  hp?: number
  maxHp?: number
  lv?: number
  cards?: HandCard[]
  cardsAuthoritative?: boolean
  [k: string]: unknown
}

export interface MonsterInfo {
  id: number
  nick?: string
  /** 网关从 gameCatalog 的怪物表补的名字（服务端 nick 为空） */
  name?: string
  /** 怪物称号（gameCatalog 的 title） */
  title?: string
  heroId?: number
  heroName?: string
  monsterType?: number
  monsterIndex?: number
  /**
   * 被主动攻击时会不会反击攻击者（官方 MonsterInfoConfigure.CanCounter）。
   * false = 遇到可以先手随便打；true = 先算能不能一击击杀、挨一下反击掉多少血
   */
  canCounter?: boolean
  nodeId?: number
  hp?: number
  maxHp?: number
  attack?: number
  defense?: number
  lv?: number
  isBot?: boolean
  isMonster?: boolean
  [k: string]: unknown
}

export interface LandInfo {
  nodeId: number
  landType: number
  isCloudPoint?: boolean
  isRemote?: boolean
}

export interface PendingAction {
  name: string
  /** 网关 / 精简推送都不下发 sn：回包时按 pending 自动取 */
  playerId?: number
  isMine?: boolean
  data?: Record<string, any>
  [k: string]: unknown
}

export interface DiceInfo {
  playerId?: number
  vals?: number[]
  point?: number
  [k: string]: unknown
}

export interface BattleRole {
  playerId?: number
  atk?: number
  def?: number
  cost?: number
  maxCost?: number
  [k: string]: unknown
}

export interface BattleInfo {
  battleId?: number
  attacker?: BattleRole
  defender?: BattleRole
  cardUseState?: Record<string, boolean>
  fightBack?: boolean
  [k: string]: unknown
}

export interface LastError {
  err?: number
  msg?: string
  proto?: string
  t?: string
  [k: string]: unknown
}

export interface MapNodeInfo {
  type?: number
  x?: number
  z?: number
  /**
   * 可建造槽位 id（地图资源 LandBuildingPlants.Id，森秋幻境 82017 这类图才有）。
   * UseEffectCardC2S.TargetBuildingGuids 要填这串 id，**不是 nodeId**
   */
  buildings?: number[]
}

export interface TalentUpInfo {
  roleId?: number
  talents?: number[]
  t?: string
}

/** 账号里一个角色的养成（登录应答 ConnectS2C.player.roleCard，仅留这几列） */
export interface RolePveInfo {
  defId?: number
  /** 角色等级 */
  lv?: number
  /**
   * PVE 强化等级。到 hero_catalog 的 pvePotentialRequiredLevel（6）只是满足点潜能的
   * 前置条件，不等于已突破：两个状态要分别看
   */
  pveLevel?: number
  /** 角色突破（材料 + 皮肤奖励），和潜能也不是一回事 */
  breakThrough?: boolean
  /**
   * 已点的 PVE 潜能 id（RoleCard.pveStrengthen.talent）。含该英雄的 pvePotentialId
   * （璐璐 11201、南希露 12001）才算潜能已突破
   */
  talents?: number[]
}

export interface GameSnapshot {
  roomId: number
  state: number
  round: number
  masterId: number
  myPlayerId: number
  mapId: number
  mapDataId: number
  mode: number
  modeName: string
  mapName: string
  mapType: number
  difficulty: number
  players: PlayerInfo[]
  monsters: MonsterInfo[]
  lands: LandInfo[]
  pending: PendingAction[]
  lastDice: DiceInfo | null
  battle: BattleInfo | null
  logs: LogLine[]
  curPlayerId: number
  mapKey: string
  mapGraph: Record<string, number[]>
  mapNodes: Record<string, MapNodeInfo>
  mapMatch: number
  lastError: LastError | null
  cardInHandLimit: number
  /** 观战码（Room.watchCode）：对局开始后凭它观战，服务端可能晚一帧才下发 */
  watchCode?: string
  /** 当前观战人数（Room.watchPlayers.size） */
  watchCount?: number
  talentUp: TalentUpInfo
  /** 角色 id → 养成（登录应答里拿，潜能解锁看它） */
  pveRoles: Record<string, RolePveInfo>
  [k: string]: unknown
}

export interface GameView {
  ok?: boolean
  error?: string
  connected?: boolean
  phase?: string
  nick?: string
  accountId?: number
  sessionKey?: string
  roomStateText?: string
  /** /api/web/ws 推送：t=turn / seq=推送序号 / waiting=在等谁 */
  t?: string
  seq?: number
  waiting?: string
  note?: string
  /** 当前合法动作（id 原样回 /api/web/ws 或 /api/act 即可） */
  options?: GameOption[]
  errors?: { err?: number; msg?: string; level?: string; t?: string }[]
  game: GameSnapshot
}

/** 一条可操作项：id 是唯一契约，desc / kind 只做展示 */
export interface GameOption {
  id: string
  desc?: string
  kind?: string
}

/** /api/state */
export interface ConnState {
  ok?: boolean
  key?: string
  phase?: string
  connected?: boolean
  nick?: string
  accountId?: number
  sessionId?: number
  sidPrefix?: string
  pingMs?: number
  serverTime?: string
  beats?: number
  reconnects?: number
  uptimeSec?: number
  since?: number
  error?: string
  phone?: string
  deviceId?: string
  hasAccessToken?: boolean
  hasPassword?: boolean
  autoLogin?: boolean
  heartbeatIntervalSec?: number
  lastSeq?: number
  myPlayerId?: number
  roomId?: number
  roomState?: number
  /** 观战码（/api/state）：对局开始后才下发 */
  watchCode?: string
}

export interface EventsResponse {
  events?: LogLine[]
  lastSeq?: number
}

export interface ModeSpec {
  id: number
  name: string
  kind: string
  seasonal?: boolean
  hasDifficulty?: boolean
  hasUpgrade?: boolean
  defaultUpgrade?: number
  labels?: string[]
}

export interface MapSpec {
  id: number
  mode: number
  name: string
  hasStory?: boolean
}

export interface RoomOptions {
  ok?: boolean
  modes?: ModeSpec[]
  maps?: MapSpec[]
  defaultMap?: Record<string, number>
}

export interface HeroSkill {
  id: number
  name?: string
  cooldown?: number
}

export interface HeroInfo {
  id: number
  name?: string
  title?: string
  /** PVP 主动技能 id（hero_catalog.json 里 cooldown > 0 的那个） */
  activeSkillId?: number
  skills?: HeroSkill[]
  /** PVE 主动技能 id：南希露 120 是 12002（PVP 12001），米米 108 两边同为 10801 */
  pveActiveSkillId?: number
  pveSkills?: HeroSkill[]
  /** PVE 潜能升级后的主动技能（120 → 12003） */
  pvePotentialActiveSkillId?: number
  pvePotentialSkills?: HeroSkill[]
  /**
   * 潜能 id（gameCatalog 的 pvePotentials[].id，璐璐 112 → 11201）。
   * 「潜能突破」的唯一判据：账号 pveRoles 的 talents 列表里出现它才算突破了
   */
  pvePotentialId?: number
  /**
   * 潜能的前置门槛：PVE 强化到这条线（全是 6）才能点潜能。
   * 到了 6 级不一定已经突破，真正突破要消耗材料单独点一次
   */
  pvePotentialRequiredLevel?: number
  [k: string]: unknown
}

export interface HeroesResponse {
  ok?: boolean
  count?: number
  heroes?: HeroInfo[]
  names?: Record<string, string>
  skillTable?: Record<string, { name?: string; cooldown?: number; heroId?: number }>
}

export interface CardInfo {
  name?: string
  desc?: string
  cost?: number
  cardType?: number
  target?: number
  [k: string]: unknown
}

export interface CardsResponse {
  ok?: boolean
  count?: number
  cards?: Record<string, CardInfo>
}

export interface ChipInfo {
  name?: string
  desc?: string
  quality?: number
  qualityName?: string
  tags?: unknown[]
  [k: string]: unknown
}

export interface ChipsResponse {
  ok?: boolean
  count?: number
  chips?: Record<string, ChipInfo>
  modes?: Record<string, { name?: string; handLimit?: number }>
}

/** 房间列表里的一条（/api/rooms） */
export interface RoomEntry {
  roomId: number
  mode: number
  modeName: string
  mapId: number
  mapName: string
  roomServerId: number
  masterId: number
  playerCount: number
  isPwd: boolean
  difficulty: number
  upgradePlan?: number
}

/** 可选中单位（玩家 + 怪物共用一份目标列表） */
export interface TargetUnit {
  id: number
  name: string
  title?: string
  hp?: number
  maxHp?: number
  atk?: number
  def?: number
  nodeId?: number
  isSelf: boolean
  isBot: boolean
  monster: boolean
  dead: boolean
}

/** 单位 / 地块的关系口径：PVE 里敌方 = 怪物，友方 / 角色 = 玩家 */
export type UnitRelation = 'self' | 'ally' | 'player' | 'hostile' | 'monster' | 'any'

/** 单位限制：需要几个、什么关系（max=null 表示不限） */
export interface AbilityUnitRule {
  min: number
  max: number | null
  relation?: UnitRelation
  /** 需要目标身上的 buff / debuff（快照里看不到，只做提示，服务端校验） */
  requiresBuff?: string
}

/** 地块限制：需要几个、什么地块（buildable = 可放置建筑，快照判断不了，服务端校验） */
export interface AbilityNodeRule {
  min: number
  max: number | null
  land?: 'any' | 'buildable'
}

/** 释放前提：不消耗目标，只要求范围内存在满足关系的单位 */
export interface AbilityPresenceRule {
  range: number
  relation: UnitRelation
  min?: number
}

/** 技能 / 卡牌的释放条件（/api/abilities） */
export interface AbilityCondition {
  id: number
  kind: 'card' | 'skill'
  name: string
  desc: string
  /** normal=普通主动；battle=战斗窗口；counter=反制；auto=自动；unusable=不能用；passive=被动；special=特殊 */
  use: 'normal' | 'battle' | 'counter' | 'auto' | 'unusable' | 'passive' | 'special'
  /** 距离上限（BFS 最短步数，从自己所在格起算）；null = 不限距离 */
  range: number | null
  units: AbilityUnitRule | null
  nodes: AbilityNodeRule | null
  presence: AbilityPresenceRule | null
  /** 群体影响范围：只做展示，不参与目标校验 */
  aoe: { range: number; relation: UnitRelation } | null
  extra: 'dice' | 'direction' | 'choice' | 'cardSelect' | null
  /** 方向类卡牌（20011 方向抉择 / 20026 定向加速）可以选来路 */
  directionBreakBacktrack?: boolean
  cardSelect?: { min: number; max: number | null }
  /** normal=正常；ignore=PVP 专用，PVE 忽略；unsupported=PVE 不支持 */
  pve: 'normal' | 'ignore' | 'unsupported'
  source?: string
  note?: string
  heroId?: number
  heroName?: string
  cooldown?: number
}

export interface AbilitiesResponse {
  ok?: boolean
  version?: number
  generatedAt?: string
  cards?: Record<string, AbilityCondition>
  skills?: Record<string, AbilityCondition>
  [k: string]: unknown
}
