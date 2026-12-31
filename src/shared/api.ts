import { useCallback, useEffect, useRef, useState } from 'react';

import { authToken, withAuthQuery } from './auth';
import { sessionBase, resetRoutes } from './config';

export interface SessionSummary {
  key: string;
  phone: string;
  nick: string;
  phase: string;
  connected: boolean;
  accountId: number;
  sessionId: number;
  pingMs: number;
  roomId: number;
  roomState: number;
  myPlayerId: number;
  hasAccessToken: boolean;
  hasPassword: boolean;
  error?: string;
}

export interface StateResponse {
  ok?: boolean;
  key?: string;
  phase?: string;
  connected?: boolean;
  nick?: string;
  accountId?: number;
  platform?: string;
  authMode?: string;
  canExternalLogin?: boolean;
  authUid?: number;
  authNick?: string;
  authPlatform?: string;
  error?: string;
}

export interface SessionsResponse {
  ok: boolean;
  count: number;
  sessions: SessionSummary[];
  saved: Array<{ key: string; phone?: string; nick?: string; hasAccessToken?: boolean }>;
}

export interface RoomModeSpec {
  id: number;
  name: string;
  kind: 'pve' | 'pvp' | string;
  seasonal: boolean;
  hasDifficulty: boolean;
  hasUpgrade: boolean;
  defaultUpgrade: number;
  labels: string[];
}

export interface RoomMapSpec {
  maxDifficulty?: number;
  id: number;
  mode: number;
  name: string;
  hasStory: boolean;
}

export interface RoomOptionsResponse {
  ok: boolean;
  modes: RoomModeSpec[];
  maps: RoomMapSpec[];
  defaultMap: Record<string, number>;
}

export interface LobbyRoomItem {
  roomName?: string;
  speedType?: number;
  timePlan?: number;
  roomId: number;
  mode: number;
  modeName: string;
  mapId: number;
  mapName: string;
  roomServerId: number;
  masterId: number;
  playerCount: number;
  isPwd: boolean;
  difficulty: number;
  upgradePlan: number;
}

export interface ActionOption {
  id: string;
  desc: string;
  kind?: string;
  meta?: Record<string, unknown>;
}

export interface GameLogEntry {
  seq?: number;
  t?: string;
  msg?: string;
  text?: string;
  kind?: string;
}

export interface HandCardSnapshot {
  cardId?: number;
  uniqueId?: number;
  name?: string;
  cost?: number;
  battleCost?: number;
  cardType?: number;
  description?: string;
  temp?: boolean;
}

export interface CardCatalogEntry {
  name?: string;
  cost?: number | string;
  cardType?: number | string;
  target?: unknown;
  description?: string;
}

export interface StatusSnapshot {
  teamId?: number;
  notSelect?: boolean;
  buffs?: Record<string, { buffId: number; progress?: number; keepRound?: number }>;
  cureNum?: number;
  salaryNum?: number;
  markNum?: number;
  counterNum?: number;
  modifyNum?: number;
  energyNum?: number;
}

export interface GamePlayerSnapshot extends StatusSnapshot {
  relics?: number[];
  battleStats?: Record<string, number>;
  id: number;
  nick?: string;
  slot?: number;
  heroId?: number;
  heroName?: string;
  activeSkillId?: number;
  skillCd?: number;
  skillCds?: Record<string, number>;
  /** 服务端 RoomHeroCardChangeS2C 写入的权威手牌（带 name / uniqueId） */
  cards?: HandCardSnapshot[];
  nodeId?: number;
  hp?: number;
  maxHp?: number;
  beBornNodeId?: number;
  star?: number;
  gold?: number;
  attack?: number;
  atk?: number;
  defense?: number;
  def?: number;
  heroAffirmed?: boolean;
  pveLevel?: number;
  ready?: boolean;
  roomReady?: boolean;
  standingPainting?: number;
  isBot?: boolean;
  /** /api/game 会补上「是不是我」：前端不必自己比 myPlayerId */
  isSelf?: boolean;
  moveRemain?: number;
  movePoint?: number;
  movedSteps?: number;
  dicePoint?: number;
  /** 上一步从哪来（移动时排除来路，除非方向卡生效） */
  backNodeId?: number;
  /** 下一个岔路口的候选（不是相邻格，必须过邻接表校验） */
  frontNodeIds?: number[];
  /** 服务端回显「这个潜能正在生效」（PVE 技能 id 靠它判定） */
  pveTalentId?: number;
  /** 服务端实际接受过的技能 id（潜能换 id 的运行时证据） */
  lastSkillId?: number;
  lv?: number;
  useAdorn?: number;
  affirmedSkin?: boolean;
  loadProgress?: number;
  useCardNum?: number;
  useCardMaxNum?: number;
  hand?: Array<{
    id?: number;
    cardId?: number;
    name?: string;
    cost?: number;
    idx?: number;
  }>;
  skills?: Array<{
    id?: number;
    name?: string;
    cd?: number;
    cooldown?: number;
  }>;
}

export interface GameMonsterSnapshot extends StatusSnapshot {
  monsterType?: number;
  monsterIndex?: number;
  canCounter?: boolean;
  id: number;
  name?: string;
  title?: string;
  heroId?: number;
  heroName?: string;
  nodeId?: number;
  hp?: number;
  maxHp?: number;
  attack?: number;
  defense?: number;
  lv?: number;
}

export interface GameLandSnapshot {
  nodeId?: number;
  node_id?: number;
  id?: number;
  landType?: number;
  type?: number;
  ownerId?: number;
}

/** 服务端下发的待处理动作（PredictActionS2C 的队列条目）。 */
export interface PendingAction {
  /** 对应 C2S 协议号 */
  id?: number;
  /** C2S 协议名（如 UseEffectCardC2S） */
  name?: string;
  proto?: string;
  playerId?: number;
  /** 回显序号：直接发协议时必须带进 info.sn */
  sn?: number;
  notBro?: boolean;
  /** /api/game 补的「这条等我处理」 */
  isMine?: boolean;
  data?: Record<string, unknown> | null;
}

/** 战斗一方（Battle.BattleRole）：cost 是剩余资源点数，不是已用点数。 */
export interface GameBattleRole {
  chainAttacker?: number;
  chainAttackDamage?: number;
  incHp?: number;
  atk?: number;
  def?: number;
  minAtk?: number;
  maxAtk?: number;
  minDef?: number;
  maxDef?: number;
  dodge?: boolean;
  playerId?: number;
  heroId?: number;
  hp?: number;
  maxHp?: number;
  cost?: number;
  maxCost?: number;
  useCards?: Array<Record<string, unknown>>;
  [k: string]: unknown;
}

export interface GameBattleSnapshot {
  battleId?: number | string;
  isEnd?: boolean;
  isPursuit?: boolean;
  fightBack?: boolean;
  uiRolls?: Record<string, number>;
  uiChoice?: {playerId: number; dodge: boolean; val: number};
  attacker?: GameBattleRole;
  defender?: GameBattleRole;
  /** playerId → 本场是否已出过牌（PVP 一场一张） */
  cardUseState?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface RelicContest {
  stage: number;
  sn?: number;
  relicIds?: number[];
  choices?: Record<string, { id?: number; locked?: boolean; point?: number }>;
  rolls?: { relicId: number; round?: number; winner?: number; dicePoint: Record<string, number> }[];
  assign?: Record<string, number>;
}

export interface PveObjective {
  missionId?: number;
  clueId?: number;
  missionState?: number;
  state?: number;
  targets?: { targetNum?: number; targetId?: number[]; targetType?: number }[];
}

export interface MatchTeam {
  id:string; mode:number; mapId:number; difficulty:number; state:number; leaderId:number;
  players?:{id:number;nick:string;ready:boolean}[];
  estimatedWaitTime?:number;
}
export type FriendEntry = {
  playerId:string; name?:string; note?:string; lv?:number; isOnline?:boolean; isBusy?:boolean; time?:number;
};
export type RoomInvite = FriendEntry & {
  roomId:string; roomName?:string; valid:boolean; playerCount?:number; mapId?:number;
};
export interface GameSnapshot {
  friends?:FriendEntry[];
  friendRequests?:FriendEntry[];
  roomInvites?:RoomInvite[];
  matchTeam?:MatchTeam|null;
  matchInvite?:{id:string;name:string}|null;
  settingsRevision?: number;
  unlockedDifficulty?: number;
  isMatchRoom?: boolean;
  masterId?: number;
  roomName?: string;
  isPwd?: boolean;
  ownedSkins?: number[];
  mapMissions?: Record<string, PveObjective>;
  gameProgress?: number;
  gameMaxProgress?: number;
  playerTotalDie?: number;
  delayProgressMapEvent?: Record<string, number>;
  lastMapEvent?: number;
  votes?: Record<string, { selectId?: number; affirm?: boolean; point?: number }>;
  voteIds?: number[];
  votePoints?: Record<string, number>;
  voteSn?: number;
  voteCamp?: number;
  relicContend?: RelicContest;
  clueNum?: number;
  clues?: Record<string, PveObjective>;
  roomId: number;
  state: number;
  round: number;
  myPlayerId: number;
  curPlayerId: number;
  mapId: number;
  mapDataId: number;
  mode: number;
  modeName: string;
  mapName: string;
  mapType: number;
  difficulty: number;
  speedType: number;
  timePlan: number;
  upgradePlan: number;
  roomLabel: number;
  skipStory: boolean;
  mapKey: string;
  mapGraph: Record<string, number[]>;
  mapNodes: Record<
    string,
    { x?: number; z?: number; type?: number; spawn?: number; name?: string; buildings?: number[] }
  >;
  players: GamePlayerSnapshot[];
  monsters: GameMonsterSnapshot[];
  lands: GameLandSnapshot[];
  pending: PendingAction[];
  shadowTiles?: Record<string, { uid: string; index: number; rounds: number }[]>;
  motionEvents?: { seq: number; dice?: GameSnapshot['lastDice']; move?: GameSnapshot['lastMove'] }[];
  moveRemain?: Record<string, number>;
  lastDice: { seq?: number; forceDir?: boolean; isControlMovePoint?: boolean; playerId?: number; vals?: number[]; point?: number; movePoint?: number } | null;
  lastMove: { seq?: number; remaining?: number; end?: boolean; playerId?: number; from?: number; to?: number; nodeIds?: number[]; path?: number[] } | null;
  battle: GameBattleSnapshot | null;
  logs: GameLogEntry[];
  lastError: { code?: number; err?: number; msg?: string; proto?: string; t?: string } | null;
  watchCode?: string;
  /** 账号养成（PVE 技能 id / 潜能突破判定）：{ "112": {lv,pveLevel,talents} } */
  pveRoles?: Record<string, { lv?: number; pveLevel?: number; talents?: number[] }>;
  talentUp?: Record<string, unknown>;
  gameFinish?: { roomId?: number; finishTime?: number; winer?: number; t?: string } | null;
  cardInHandLimit?: number;
}

/** GET /api/game 的响应体：快照 + 连接信息 */
export interface GameViewResponse {
  changeSeq?: number;
  ok: boolean;
  connected: boolean;
  phase: string;
  nick: string;
  accountId: number;
  sessionKey: string;
  roomStateText: string;
  game: GameSnapshot;
}

/** 单位 / 地块的关系口径：PVE 里敌方 = 怪物，友方 / 角色 = 玩家 */
export type UnitRelation = 'self' | 'ally' | 'player' | 'hostile' | 'monster' | 'any';

/** 单位限制：需要几个、什么关系（max=null 表示不限） */
export interface AbilityUnitRule {
  min: number;
  max: number | null;
  relation?: UnitRelation;
  /** 目标所需状态，由服务端校验 */
  requiresBuff?: string;
}

/** 地块限制：需要几个、什么地块（buildable = 只能落在带建筑槽位的地块） */
export interface AbilityNodeRule {
  min: number;
  max: number | null;
  land?: 'any' | 'buildable';
}

/** 释放前提：不消耗目标，只要求范围内存在满足关系的单位 */
export interface AbilityPresenceRule {
  range: number;
  relation: UnitRelation;
  min?: number;
}

/** 技能 / 卡牌的释放条件（GET /api/abilities） */
export interface AbilityCondition {
  id: number;
  kind: 'card' | 'skill';
  name: string;
  desc: string;
  /** normal=普通主动；battle=战斗窗口；counter=反制；auto=自动；unusable=不能用；passive=被动 */
  use: 'normal' | 'battle' | 'counter' | 'auto' | 'unusable' | 'passive' | 'special';
  /** 距离上限（BFS 最短步数）；null = 不限距离 */
  range: number | null;
  units: AbilityUnitRule | null;
  nodes: AbilityNodeRule | null;
  presence: AbilityPresenceRule | null;
  aoe: { range: number; relation: UnitRelation } | null;
  extra: 'dice' | 'direction' | 'choice' | 'cardSelect' | null;
  /** 方向类卡牌（20011 方向抉择 / 20026 定向加速）可以选来路 */
  directionBreakBacktrack?: boolean;
  cardSelect?: { min: number; max: number | null };
  /** normal=正常；ignore=PVP 专用，PVE 忽略；unsupported=PVE 不支持 */
  pve: 'normal' | 'ignore' | 'unsupported';
  source?: string;
  note?: string;
  heroId?: number;
  heroName?: string;
  cooldown?: number;
}

export interface AbilitiesResponse {
  ok?: boolean;
  version?: number;
  generatedAt?: string;
  cards?: Record<string, AbilityCondition>;
  skills?: Record<string, AbilityCondition>;
  [k: string]: unknown;
}

export interface HeroSkillInfo {
  id?: number;
  name?: string;
  cooldown?: number;
}

/** /api/heroes 的英雄条目：PVP / PVE / 潜能是三套技能 id */
export interface HeroCatalogEntry {
  id: number;
  name?: string;
  skills?: HeroSkillInfo[];
  pveSkills?: HeroSkillInfo[];
  pvePotentialSkills?: HeroSkillInfo[];
  activeSkillId?: number;
  pveActiveSkillId?: number;
  pvePotentialActiveSkillId?: number;
  pvePotentialId?: number;
}

export interface HeroesResponse {
  ok: boolean;
  count: number;
  heroes: HeroCatalogEntry[];
  names: Record<string, string>;
  skillTable: Record<string, { name?: string; cooldown?: number; heroId?: number }>;
}

/** 筹码 / 遗物 / 天赋表（PVE 候选的名字与描述都在这） */
export interface ChipEntry {
  name?: string;
  qualityName?: string;
  desc?: string;
  [k: string]: unknown;
}

export interface ChipsResponse {
  ok: boolean;
  count: number;
  chips: Record<string, ChipEntry>;
  modes?: Array<Record<string, unknown>>;
}

async function reqJson<T>(url: string, init?: RequestInit, loginToken?: string): Promise<T> {
  const token = loginToken || authToken();
  const base = await sessionBase(token);
  const res = await fetch(base + url, {
    ...init,
    // headers 必须放在 ...init 之后：否则调用方传的空 init.headers 会把 X-Auth-Token 盖掉
    headers: token
      ? { 'Content-Type': 'application/json', 'X-Auth-Token': token }
      : { 'Content-Type': 'application/json', ...init?.headers },
  });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { ok: false, error: text || `HTTP ${res.status}` };
  }
  if (!res.ok && typeof data === 'object' && data && !('ok' in data)) {
    return { error: `HTTP ${res.status}`, ...(data as object), ok: false } as T;
  }
  if (res.ok && (url.endsWith('/logout') || init?.method === 'DELETE')) resetRoutes();
  return data as T;
}

export function sessionPrefix(key: string): string {
  const k = key.trim();
  return !k ? '/api' : `/api/s/${encodeURIComponent(k)}`;
}

export const api = {
  getSessions: () => reqJson<SessionsResponse>('/api/sessions'),
  createSession: (payload: { phone: string; password?: string; deviceId?: string; key?: string }) =>
    reqJson<Record<string, unknown>>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteSession: (key: string) =>
    reqJson<Record<string, unknown>>(`/api/sessions/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }),
  login: (key: string, payload: { phone: string; password?: string; deviceId?: string }, token: string) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/login`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token),
  loginLink: (token: string, xswtoken: string) =>
    reqJson<Record<string, unknown>>('/api/login', {
      method: 'POST', redirect: 'error', cache: 'no-store',
      body: JSON.stringify({ xswtoken }),
    }, token),
  getState: (key: string = '') => reqJson<StateResponse>(`${sessionPrefix(key)}/state`),
  logout: (key: string) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/logout`, { method: 'POST' }),
  reconnect: (key: string) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/reconnect`, { method: 'POST' }),
  getRoomOptions: () => reqJson<RoomOptionsResponse>('/api/room-options'),
  getCards: () =>
    reqJson<{ ok: boolean; count: number; cards: Record<string, CardCatalogEntry> }>('/api/cards'),
  getChips: () => reqJson<ChipsResponse>('/api/chips'),
  getGame: (key: string, signal?: AbortSignal) => reqJson<GameViewResponse>(`${sessionPrefix(key)}/game`, { signal }),
  getAbilities: () => reqJson<AbilitiesResponse>('/api/abilities'),
  getHeroes: () => reqJson<HeroesResponse>('/api/heroes'),
  /** 原始协议：values 必须自带 info.sn（/api/send 不像 /api/act 那样自动补） */
  sendRaw: (key: string, type: string, values: Record<string, unknown>) =>
    reqJson<{ ok: boolean; sent?: Record<string, unknown>; error?: string }>(
      `${sessionPrefix(key)}/send`,
      { method: 'POST', body: JSON.stringify({ type, values }) },
    ),
  getRooms: (key: string, mode: string | number = 4) =>
    reqJson<{ ok: boolean; count: number; rooms: LobbyRoomItem[]; error?: string }>(
      `${sessionPrefix(key)}/rooms?mode=${encodeURIComponent(String(mode))}`,
    ),
  act: (key: string, body: Record<string, unknown>) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/act`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  aiHelp: (key: string) =>
    reqJson<{ ok: boolean; help: string; ws: string; webWs: string }>(`${sessionPrefix(key)}/ai/help`),
  aiCmd: (key: string, c: string) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/ai/cmd`, {
      method: 'POST',
      body: JSON.stringify({ c }),
    }),
  getIllegal: (key: string, limit = 20) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/illegal?limit=${limit}`),
};

// -------------------------------------------------------------------- SSE 对局

/** 日志最多留这么多条：/api/game 每次都回全量，不截会越滚越大 */
const MAX_LOGS = 320;

function mergeLogs(prev: GameLogEntry[], next: GameLogEntry[]): GameLogEntry[] {
  if (!next.length) return prev;
  const seen = new Set(prev.map((x) => `${x.seq ?? ''}|${x.t ?? ''}|${x.msg ?? x.text ?? ''}`));
  const merged = [...prev];
  for (const item of next) {
    const sig = `${item.seq ?? ''}|${item.t ?? ''}|${item.msg ?? item.text ?? ''}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    merged.push(item);
  }
  return merged.slice(-MAX_LOGS);
}

/** changed 事件里的 changeSeq；解析失败返回 0（当作「变了」处理）。 */
function readChangeSeq(ev: Event): number {
  try {
    const raw = (ev as MessageEvent).data;
    if (!raw) return 0;
    const n = Number(JSON.parse(raw).changeSeq || 0);
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export interface GameLive {
  snapshot: GameViewResponse | null;
  game: GameSnapshot | null;
  logs: GameLogEntry[];
  /** connecting=正在建连；open=已收到 hello/ping；closed=断了（自动重连 + 轮询兜底） */
  sseState: 'connecting' | 'open' | 'closed';
  lastError: string;
  busy: boolean;
  setLastError: (msg: string) => void;
  /** POST /api/act：高层动作，sn 由网关按 pending 自动补；返回空串 = 成功，否则是失败原因 */
  act: (body: Record<string, unknown>) => Promise<string>;
  /** POST /api/send：原始协议，values 必须自带 info.sn；返回空串 = 成功 */
  sendRaw: (proto: string, values: Record<string, unknown>) => Promise<string>;
  refresh: () => void;
}

/** SSE v2 首次连接和重连均发送完整快照；v1 及断线时使用 HTTP。 */
export function useGameLive(sessionKey: string): GameLive {
  const [snapshot, setSnapshot] = useState<GameViewResponse | null>(null);
  const [logs, setLogs] = useState<GameLogEntry[]>([]);
  const [sseState, setSseState] = useState<'connecting' | 'open' | 'closed'>('connecting');
  const [lastError, setLastError] = useState('');
  const [busy, setBusy] = useState(false);

  const keyRef = useRef(sessionKey);
  const busyRef = useRef(false);
  const pull = useRef<() => void>(() => {});
  const afterAction = useRef<() => void>(() => {});
  const refresh = useCallback(() => pull.current(), []);

  useEffect(() => {
    keyRef.current = sessionKey;
    setSnapshot(null);
    setLogs([]);
    if (!authToken()) {
      setSseState('closed');
      setLastError('未绑定 AuthToken：点右上角「登录」填写');
      return;
    }

    let source: EventSource | undefined;
    let mode: 'connecting' | 'legacy' | 'snapshot' | 'offline' = 'connecting';
    let lastSignal = Date.now();
    let revision = -1;
    let lastPull = 0;
    let pending: number | undefined;
    let request: AbortController | undefined;
    let again = false;
    let authBlocked = false;

    function cancelPull() {
      clearTimeout(pending);
      pending = undefined;
      again = false;
      request?.abort();
      request = undefined;
    }

    function apply(view: GameViewResponse) {
      if (!view.ok || !view.game) {
        const raw = view as unknown as { code?: number; error?: string; message?: string };
        if (raw?.code === 401 || raw?.code === 403) {
          authBlocked = true;
          source?.close();
          source = undefined;
          offline();
        }
        throw new Error(raw?.error || raw?.message || '对局快照无效');
      }
      authBlocked = false;
      if (mode === 'snapshot' && view.changeSeq != null) {
        if (view.changeSeq < revision) return;
        revision = view.changeSeq;
      }
      setSnapshot(view);
      setLogs(prev => mergeLogs(prev, view.game.logs || []));
      setLastError('');
    }

    async function fetchGame() {
      if (request) {
        again = true;
        return;
      }
      const current = new AbortController();
      request = current;
      lastPull = Date.now();
      try {
        const view = await api.getGame(sessionKey, current.signal);
        if (!current.signal.aborted) apply(view);
      } catch (e) {
        if (!current.signal.aborted) setLastError('拉取对局快照失败：' + (e as Error).message);
      } finally {
        if (request === current) {
          request = undefined;
          if (again) {
            again = false;
            queuePull();
          }
        }
      }
    }

    // 仅旧网关和离线兜底使用。合并动作回包与 changed 通知。
    function queuePull() {
      if (pending != null || mode === 'snapshot') return;
      pending = window.setTimeout(() => {
        pending = undefined;
        void fetchGame();
      }, Math.max(120, lastPull + 500 - Date.now()));
    }
    pull.current = fetchGame;
    afterAction.current = queuePull;

    function offline() {
      mode = 'offline';
      setSseState('closed');
    }

    let disposed = false;
    let resolving = false;
    async function connect() {
      if (resolving) return;
      resolving = true;
      const token = authToken();
      let base: string;
      try {
        base = await sessionBase(token);
      } catch {
        if (!disposed) offline();
        return;
      } finally {
        resolving = false;
      }
      if (disposed || !token || token !== authToken()) return;
      if (typeof EventSource === 'undefined') {
        offline();
        return;
      }
      const stream = new EventSource(withAuthQuery(base + sessionPrefix(sessionKey) + '/sse?snapshot=1'));
      source = stream;
      lastSignal = Date.now();
      stream.addEventListener('hello', ev => {
        if (source !== stream) return;
        cancelPull();
        lastSignal = Date.now();
        revision = -1;
        let proto = '';
        try { proto = JSON.parse(ev.data).proto; } catch { /* 兼容旧网关 */ }
        mode = proto === 'xingshu-sse/2' ? 'connecting' : 'legacy';
        if (mode === 'legacy') {
          setSseState('open');
          void fetchGame();
        }
      });
      stream.addEventListener('snapshot', ev => {
        if (source !== stream) return;
        try {
          const view: GameViewResponse = JSON.parse(ev.data);
          if (!Number.isSafeInteger(view.changeSeq)) throw new Error('快照序号缺失');
          cancelPull();
          mode = 'snapshot';
          apply(view);
          lastSignal = Date.now();
          setSseState('open');
        } catch {
          offline();
          queuePull();
        }
      });
      stream.addEventListener('changed', ev => {
        if (source !== stream || mode === 'snapshot') return;
        mode = 'legacy';
        lastSignal = Date.now();
        setSseState('open');
        const seq = readChangeSeq(ev);
        if (seq > 0 && seq <= revision) return;
        revision = seq;
        queuePull();
      });
      stream.addEventListener('ping', () => {
        if (source === stream && (mode === 'snapshot' || mode === 'legacy')) lastSignal = Date.now();
      });
      stream.onerror = () => {
        if (source === stream) offline();
      };
    }

    setSseState('connecting');
    connect();
    // EventSource 自行重连。连接无响应或永久关闭时主动重建，等待期间低频补拉。
    const watchdog = window.setInterval(() => {
      if (authBlocked) return;
      const now = Date.now();
      const silent = now - lastSignal;
      if (mode === 'connecting' && silent < 3000) return;
      if ((mode === 'snapshot' || mode === 'legacy') && silent < 30000) return;
      offline();
      if (!source && !resolving && silent >= 5000) {
        lastSignal = now;
        void connect();
      }
      if (source && (silent >= 30000 || (source.readyState === EventSource.CLOSED && silent >= 5000))) {
        source.close();
        connect();
      }
      if (!request && !busyRef.current && now - lastPull >= 2500) void fetchGame();
    }, 500);

    return () => {
      disposed = true;
      window.clearInterval(watchdog);
      source?.close();
      source = undefined;
      cancelPull();
      pull.current = afterAction.current = () => {};
    };
  }, [sessionKey]);

  const act = useCallback(
    async (body: Record<string, unknown>) => {
      if (busyRef.current) return '上一条动作还在发送中';
      busyRef.current = true;
      setBusy(true);
      setLastError('');
      try {
        const res = await api.act(keyRef.current, body);
        const ok = (res as { ok?: boolean } | null)?.ok;
        if (ok === false) {
          const msg = String((res as { error?: string }).error || '动作发送失败');
          setLastError(msg);
          return msg;
        }
        return '';
      } catch (e) {
        const msg = `动作发送失败：${(e as Error)?.message || e}`;
        setLastError(msg);
        return msg;
      } finally {
        busyRef.current = false;
        setBusy(false);
        afterAction.current();
      }
    },
    [],
  );

  const sendRaw = useCallback(
    async (proto: string, values: Record<string, unknown>) => {
      if (busyRef.current) return '上一条协议还在发送中';
      busyRef.current = true;
      setBusy(true);
      setLastError('');
      try {
        const res = await api.sendRaw(keyRef.current, proto, values);
        if (!res || res.ok === false) {
          const msg = String(res?.error || `${proto} 发送失败`);
          setLastError(msg);
          return msg;
        }
        return '';
      } catch (e) {
        const msg = `${proto} 发送失败：${(e as Error)?.message || e}`;
        setLastError(msg);
        return msg;
      } finally {
        busyRef.current = false;
        setBusy(false);
        afterAction.current();
      }
    },
    [],
  );

  return {
    snapshot,
    game: snapshot?.game ?? null,
    logs,
    sseState,
    lastError,
    busy,
    setLastError,
    act,
    sendRaw,
    refresh,
  };
}
