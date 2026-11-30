import { computed, reactive } from 'vue'
import type {
  AbilitiesResponse, CardInfo, ChipsResponse, GameSnapshot, GameView, HeroesResponse,
  LogLine, PendingAction, PlayerInfo, RoomOptions,
} from './types'

/**
 * 全局单例 store：原来的两个页面靠一堆模块级 let 变量共享状态，
 * 这里换成 reactive 对象，组件直接 import，省掉十几层 prop 传递。
 */
export interface StoreState {
  view: GameView | null
  connError: string
  roomMeta: RoomOptions | null
  heroData: HeroesResponse | null
  cardTable: Record<string, CardInfo> | null
  chipData: ChipsResponse | null
  /** 技能 / 卡牌的释放条件（地块 + 距离 + 单位） */
  abilityData: AbilitiesResponse | null
  skillNames: Record<string, string>
  skillCds: Record<string, number>
  skillHero: Record<string, number>
  /** 选中的单位 id（玩家 + 怪物共用一份，技能 / 出牌 / 落点都用它） */
  targets: number[]
  /**
   * 选中的地块（nodeId）。有些主动技能/卡牌只吃 TargetNodeIds：
   * 不选地板时服务端会回 11019/11032 之类的“参数不对”，看起来像技能放不出来。
   */
  targetNodes: number[]
  targetRoom: number
  /**
   * 底部操作台选中的手牌（uniqueId）。0 = 没选。
   *
   * <p>对齐客户端：点卡先选中、棋盘选目标、再确认才发 UseEffectCardC2S，
   * 而不是像以前那样一点就把牌打出去。和 selectedSkillId 互斥。
   */
  selectedCardUid: number
  /** 底部操作台选中的技能 id。0 = 没选（与 selectedCardUid 互斥） */
  selectedSkillId: number
  /**
   * 方向类卡牌（20011 方向抉择 / 20026 定向加速）生效期间为 true：
   * 下一次移动 / 选方向时允许选来路（backNodeId），移动完成后清除。
   */
  directionBreak: boolean
  /**
   * 地图上的「待处理」弹窗开着吗。
   *
   * <p>对局中右侧操作台不再摆待处理表单：服务端下发需要回应的协议时直接弹在地图上，
   * 收起后点棋盘右上角的「待处理」徽标（或右下角主圆钮）重开。
   */
  actionOpen: boolean
  /** 「战况」悬浮窗开着吗（可拖动，位置存在 localStorage） */
  statsOpen: boolean
  /** 「对局日志」悬浮窗开着吗 */
  logOpen: boolean
  logLines: LogLine[]
  logSeq: number
  busy: boolean
  metaLoading: boolean
  heroesLoading: boolean
  cardsLoading: boolean
  chipsLoading: boolean
  abilitiesLoading: boolean
}

export const store = reactive<StoreState>({
  view: null,
  connError: '',
  roomMeta: null,
  heroData: null,
  cardTable: null,
  chipData: null,
  abilityData: null,
  skillNames: {},
  skillCds: {},
  skillHero: {},
  targets: [],
  targetNodes: [],
  targetRoom: 0,
  selectedCardUid: 0,
  selectedSkillId: 0,
  directionBreak: false,
  actionOpen: false,
  statsOpen: false,
  logOpen: false,
  logLines: [],
  logSeq: 0,
  busy: false,
  metaLoading: false,
  heroesLoading: false,
  cardsLoading: false,
  chipsLoading: false,
  abilitiesLoading: false,
})

/** 未连上 / 未建房时的空快照，字段与 GameState.blank() 一致 */
export function blankGame(): GameSnapshot {
  return {
    roomId: 0,
    state: 0,
    round: 0,
    masterId: 0,
    myPlayerId: 0,
    mapId: 0,
    mapDataId: 0,
    mode: 0,
    modeName: '',
    mapName: '',
    mapType: 0,
    difficulty: 0,
    players: [],
    monsters: [],
    lands: [],
    pending: [],
    lastDice: null,
    battle: null,
    logs: [],
    curPlayerId: 0,
    mapKey: '',
    mapGraph: {},
    mapNodes: {},
    mapMatch: 0,
    lastError: null,
    cardInHandLimit: 0,
    talentUp: {},
    pveRoles: {},
  }
}

const EMPTY_GAME = blankGame()

export const game = computed<GameSnapshot>(() => store.view?.game ?? EMPTY_GAME)

export const mePlayer = computed<PlayerInfo | null>(
  () => (game.value.players || []).find((p) => p.isSelf) || null,
)

/** 只属于我的待处理动作（playerId 为 0 表示全服广播式、人人要回） */
export const myActions = computed<PendingAction[]>(() => {
  const me = game.value.myPlayerId || 0
  return (game.value.pending || []).filter((a) => !a.playerId || a.playerId === me)
})

/** 换房 / 单位离场后清掉过期目标，否则会把已经不在本局的 id 发给服务端 */
export function pruneTargets() {
  const g = game.value
  if ((g.roomId || 0) !== store.targetRoom) {
    store.targetRoom = g.roomId || 0
    store.targets = []
    store.targetNodes = []
    store.directionBreak = false
    return
  }
  const aliveNodes = new Set((g.lands || []).map((l) => l.nodeId))
  if (store.targetNodes.length) {
    const keptNodes = store.targetNodes.filter((id) => aliveNodes.has(id))
    if (keptNodes.length !== store.targetNodes.length) store.targetNodes = keptNodes
  }
  if (!store.targets.length) return
  const alive = new Set(targetUnits(g).map((u) => u.id))
  const kept = store.targets.filter((id) => alive.has(id))
  if (kept.length !== store.targets.length) store.targets = kept
}

/**
 * 点棋盘：地块和站在地块上的单位一起选中 / 取消。
 *
 * <p>客户端就是「点地板选人」：点有敌人 / 友方的格子，那位单位和该地块一起进目标；
 * 点空格子只选地块；再点同一格（或地块已选、格上单位全选）整体取消。
 * unitIds 由棋盘根据当前快照算好传进来，store 不重复解释坐标。
 *
 * <p>withNode=false 用于只吃单位目标的卡（如单体伤害）：点人只选人，不把地块塞进 targetNodeIds。
 */
export function toggleNodeTargets(nodeId: number, unitIds: number[] = [], withNode = true) {
  // 0 号出生点也是合法地块：只拦非数字，不能拿 !id 判断
  const id = Number(nodeId)
  if (!Number.isFinite(id)) return
  const ids = unitIds.map(Number).filter(Boolean)
  const hasNode = withNode && store.targetNodes.includes(id)
  const allUnits = ids.length > 0 && ids.every((u) => store.targets.includes(u))
  if (hasNode || allUnits) {
    if (withNode) store.targetNodes = store.targetNodes.filter((n) => n !== id)
    if (ids.length) store.targets = store.targets.filter((t) => !ids.includes(t))
    return
  }
  if (withNode && !hasNode) store.targetNodes.push(id)
  ids.forEach((u) => { if (!store.targets.includes(u)) store.targets.push(u) })
}

/** 只切一个单位目标（左侧角色列表 / 棋盘上点单个单位）：再点一次取消 */
export function toggleTargetUnit(id: number) {
  const n = Number(id) || 0
  if (!n) return
  if (store.targets.includes(n)) store.targets = store.targets.filter((x) => x !== n)
  else store.targets.push(n)
}

/** 可选中单位：房间玩家 + 怪物。Room.monsters 也是 Player 结构，id 就是它的 playerId */
export function targetUnits(g: GameSnapshot): TargetUnitLite[] {
  const out: TargetUnitLite[] = []
  const seen: Record<number, 1> = {}
  const push = (u: any, monster: boolean) => {
    if (!u) return
    const id = Number(u.id) || 0
    if (!id || seen[id]) return
    seen[id] = 1
    out.push({
      id,
      // 怪物的 nick 服务端不填，名字来自 gameCatalog 的怪物表（网关补在 name 里）
      name: u.nick || u.name || u.heroName || (monster ? '怪物' : '玩家' + id),
      title: u.title || '',
      hp: u.hp,
      maxHp: u.maxHp,
      atk: u.attack ?? u.atk,
      def: u.defense ?? u.def,
      nodeId: u.nodeId,
      heroId: u.heroId,
      isSelf: !!u.isSelf,
      isBot: !!u.isBot,
      monster,
      dead: u.hp != null && Number(u.hp) <= 0,
    })
  }
  ;(g.players || []).forEach((p) => push(p, false))
  ;(g.monsters || []).forEach((m) => push(m, true))
  return out
}

export interface TargetUnitLite {
  id: number
  name: string
  title?: string
  hp?: number
  maxHp?: number
  atk?: number
  def?: number
  nodeId?: number
  heroId?: number
  isSelf: boolean
  isBot: boolean
  monster: boolean
  dead: boolean
}
