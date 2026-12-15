import { useCallback, useEffect, useRef, useState } from 'react';

import { authToken, withAuthHeaders, withAuthQuery } from './auth';
import { apiUrl } from './config';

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
  star?: number;
  gold?: number;
  attack?: number;
  atk?: number;
  defense?: number;
  def?: number;
  ready?: boolean;
  roomReady?: boolean;
  isBot?: boolean;
  /** /api/game 会补上「是不是我」：前端不必自己比 myPlayerId */
  isSelf?: boolean;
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

export interface GameSnapshot {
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
  gameFinish?: { winer?: number; t?: string } | null;
  cardInHandLimit?: number;
}

/** GET /api/game 的响应体：快照 + 连接信息 */
export interface GameViewResponse {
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

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), {
    ...init,
    // headers 必须放在 ...init 之后：否则调用方传的空 init.headers 会把 X-Auth-Token 盖掉
    headers: withAuthHeaders({ 'Content-Type': 'application/json', ...((init?.headers as Record<string, string>) || {}) }),
  });
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { ok: false, error: text || `HTTP ${res.status}` };
  }
  if (!res.ok && typeof data === 'object' && data && !('ok' in data)) {
    return { ...(data as object), ok: false, error: `HTTP ${res.status}` } as T;
  }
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
  login: (key: string, payload: { phone: string; password?: string; deviceId?: string }) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/login`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: (key: string) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/logout`, { method: 'POST' }),
  reconnect: (key: string) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/reconnect`, { method: 'POST' }),
  getRoomOptions: () => reqJson<RoomOptionsResponse>('/api/room-options'),
  getCards: () =>
    reqJson<{ ok: boolean; count: number; cards: Record<string, CardCatalogEntry> }>('/api/cards'),
  getChips: () => reqJson<ChipsResponse>('/api/chips'),
  getGame: (key: string) => reqJson<GameViewResponse>(`${sessionPrefix(key)}/game`),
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

/**
 * 人的对局链路：SSE 通知 + HTTP 拉快照 + POST 发动作。
 *
 * <p>和 AI 专用（/api/web/ws）的区别：那边推的是网关已经算好的选项 id，
 * 这里是原始协议 + 完整快照，卡片 / 技能 / 目标全部由页面自己拼
 * （和旧 Vue 版 PlayView 完全一致）。
 *
 * <p>SSE 只告诉「状态变了」（changed 带 changeSeq），真正的数据靠
 * {@code GET /api/game}；SSE 没通（或 30 秒没消息）时退回 1.2s 轮询，
 * 保证断线也不会卡死。
 */
export function useGameLive(sessionKey: string): GameLive {
  const [snapshot, setSnapshot] = useState<GameViewResponse | null>(null);
  const [logs, setLogs] = useState<GameLogEntry[]>([]);
  const [sseState, setSseState] = useState<'connecting' | 'open' | 'closed'>('connecting');
  const [lastError, setLastError] = useState('');
  const [busy, setBusy] = useState(false);

  const keyRef = useRef(sessionKey);
  const aliveRef = useRef(true);
  const busyRef = useRef(false);
  /** SSE 是否处于可用状态（hello/ping 置真，error 置假） */
  const liveOkRef = useRef(false);
  /** 最后一次收到 SSE 消息的时间（ping 也算） */
  const lastAtRef = useRef(0);
  const debounceRef = useRef<number | undefined>(undefined);
  /** changed 触发拉取的最小间隔：一回合里 S2C 帧可能连着来，每帧拉一次全量快照太重 */
  const lastPullRef = useRef(0);
  /** 被节流推迟的那一次拉取（尾随补拉，保证最后一帧不丢） */
  const trailingRef = useRef<number | undefined>(undefined);
  /** 已处理过的 changeSeq：服务端重复推同一条时不再白拉一次快照 */
  const lastChangeSeqRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!authToken()) return;
    try {
      const res = await api.getGame(keyRef.current);
      if (!aliveRef.current) return;
      if (res && res.ok) {
        setSnapshot(res);
        setLastError('');
        setLogs((prev) => mergeLogs(prev, res.game?.logs || []));
      } else {
        setLastError((res as { error?: string })?.error || '网关无响应：/api/game 没有返回 ok');
      }
    } catch (e) {
      if (!aliveRef.current) return;
      setLastError(`拉取对局快照失败：${(e as Error)?.message || e}`);
    }
  }, []);

  /**
   * changed 触发的拉取：最小间隔 500ms。
   *
   * <p>服务端每帧 S2C 都会通知一次变更，移动 / 属性 / 战斗常常一回合连推十几帧；
   * 每帧都拉一遍整份快照（几十 KB）会把网关和带宽打满。节流期间来的变更不丢，
   * 到点后再补拉一次。
   */
  const pullThrottled = useCallback(() => {
    const MIN_GAP = 500;
    const now = Date.now();
    const gap = now - lastPullRef.current;
    if (gap >= MIN_GAP) {
      lastPullRef.current = now;
      void refresh();
      return;
    }
    if (trailingRef.current) return;
    trailingRef.current = window.setTimeout(() => {
      trailingRef.current = undefined;
      lastPullRef.current = Date.now();
      void refresh();
    }, MIN_GAP - gap);
  }, [refresh]);

  useEffect(() => {
    keyRef.current = sessionKey;
    aliveRef.current = true;
    liveOkRef.current = false;
    lastAtRef.current = 0;
    lastChangeSeqRef.current = 0;

    if (!authToken()) {
      setSseState('closed');
      setLastError('未绑定 AuthToken：点右上角「登录」填写');
      return () => {
        aliveRef.current = false;
      };
    }

    setSseState('connecting');
    refresh();

    let source: EventSource | null = null;

    const open = () => {
      if (!aliveRef.current || typeof EventSource === 'undefined') return;
      // EventSource 不能带自定义头，AuthToken 只能挂 query
      source = new EventSource(withAuthQuery(apiUrl(`${sessionPrefix(sessionKey)}/sse`)));
      source.addEventListener('hello', () => {
        if (!aliveRef.current) return;
        liveOkRef.current = true;
        lastAtRef.current = Date.now();
        setSseState('open');
      });
      source.addEventListener('changed', (ev) => {
        if (!aliveRef.current) return;
        liveOkRef.current = true;
        lastAtRef.current = Date.now();
        setSseState('open');
        // changeSeq 没变 = 服务端把同一条变更又推了一遍（去抖合并 / 代理重连），
        // 不用再拉快照。
        const changeSeq = readChangeSeq(ev);
        if (changeSeq > 0) {
          if (changeSeq === lastChangeSeqRef.current) return;
          lastChangeSeqRef.current = changeSeq;
        }
        // changed 只带变更计数：去抖后拉一次完整快照（连续帧不重复打网关）
        if (debounceRef.current) window.clearTimeout(debounceRef.current);
        debounceRef.current = window.setTimeout(() => {
          debounceRef.current = undefined;
          pullThrottled();
        }, 120);
      });
      source.addEventListener('ping', () => {
        if (!aliveRef.current) return;
        liveOkRef.current = true;
        lastAtRef.current = Date.now();
      });
      source.onerror = () => {
        if (!aliveRef.current) return;
        // 浏览器会自己重连；这里只把状态标成 closed，让下面的轮询兜底
        liveOkRef.current = false;
        setSseState('closed');
      };
    };

    open();

    let lastPoll = 0;
    const poll = window.setInterval(() => {
      if (!aliveRef.current || busyRef.current) return;
      // SSE 活着就不轮询（服务端 20 秒一个 ping，30 秒没动静当断了）
      if (liveOkRef.current && Date.now() - lastAtRef.current < 30_000) return;
      if (Date.now() - lastPoll < 1200) return;
      lastPoll = Date.now();
      refresh();
    }, 400);

    return () => {
      aliveRef.current = false;
      window.clearInterval(poll);
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = undefined;
      }
      if (trailingRef.current) {
        window.clearTimeout(trailingRef.current);
        trailingRef.current = undefined;
      }
      if (source) {
        source.close();
        source = null;
      }
    };
  }, [sessionKey, refresh, pullThrottled]);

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
        // 回包后状态会变，但 changed 可能还没到：补拉一次
        window.setTimeout(() => {
          if (aliveRef.current) refresh();
        }, 90);
      }
    },
    [refresh],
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
        window.setTimeout(() => {
          if (aliveRef.current) refresh();
        }, 90);
      }
    },
    [refresh],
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
