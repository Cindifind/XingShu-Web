import { useCallback, useEffect, useRef, useState } from 'react';

import { authToken, withAuthHeaders, withAuthQuery } from './auth';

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

export interface GamePlayerSnapshot {
  id: number;
  nick?: string;
  slot?: number;
  heroId?: number;
  heroName?: string;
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

export interface GameMonsterSnapshot {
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
  mapNodes: Record<string, { x?: number; z?: number; type?: number; spawn?: number; name?: string }>;
  players: GamePlayerSnapshot[];
  monsters: GameMonsterSnapshot[];
  lands: GameLandSnapshot[];
  pending: Array<{ name?: string; playerId?: number; isMine?: boolean; data?: Record<string, unknown> }>;
  lastDice: Record<string, unknown> | null;
  lastMove: { playerId?: number; from?: number; to?: number; path?: number[] } | null;
  battle: Record<string, unknown> | null;
  logs: GameLogEntry[];
  lastError: { code?: number; err?: number; msg?: string } | null;
}

export interface WebTurnState {
  phase: string;
  connected: boolean;
  nick: string;
  accountId: number;
  roomStateText: string;
  waiting: boolean;
  note: string;
  options: ActionOption[];
  errors: Array<{ err?: number; msg?: string; t?: string }>;
  game: GameSnapshot | null;
}

async function reqJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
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
  getRooms: (key: string, mode: string | number = 4) =>
    reqJson<{ ok: boolean; count: number; rooms: LobbyRoomItem[]; error?: string }>(
      `${sessionPrefix(key)}/rooms?mode=${encodeURIComponent(String(mode))}`,
    ),
  act: (key: string, body: Record<string, unknown>) =>
    reqJson<Record<string, unknown>>(`${sessionPrefix(key)}/act`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  aiViewWeb: (key: string) =>
    reqJson<WebTurnState & { ok: boolean }>(`${sessionPrefix(key)}/ai/view?format=web`),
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

export function useWebGateway(sessionKey: string) {
  const [wsState, setWsState] = useState<'connecting' | 'open' | 'closed'>('connecting');
  const [turn, setTurn] = useState<WebTurnState | null>(null);
  const [logs, setLogs] = useState<GameLogEntry[]>([]);
  const [lastWsError, setLastWsError] = useState<string>('');
  const [roomsResult, setRoomsResult] = useState<{ mode: number; list: LobbyRoomItem[] } | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let alive = true;
    let retryTimer: number | undefined;
    let attempt = 0;

    // 切账号时先拉一次 HTTP 快照，免得等首帧期间空白；没 token 时接口一律 401，不拉
    if (authToken()) {
      api.aiViewWeb(sessionKey).then((snap) => {
        if (!alive || !snap || snap.ok === false) return;
        setTurn(snap);
        if (snap.game?.logs?.length) {
          setLogs(snap.game.logs);
        } else {
          setLogs([]);
        }
      }).catch(() => {});
    }

    const connect = () => {
      if (!alive) return;
      // 没 token 连也白连（服务端 4001 踢掉），干脆不建连：页面保持可看
      if (!authToken()) {
        setWsState('closed');
        setLastWsError('未绑定 AuthToken：点右上角「登录」填写');
        return;
      }
      setWsState('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      // 不再有 default 会话：没指定账号就不带 key，由 AuthToken 决定归属
      const key = sessionKey.trim();
      const base = `${proto}//${window.location.host}/api/web/ws`;
      const wsUrl = withAuthQuery(key ? `${base}?key=${encodeURIComponent(key)}` : base);
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!alive) return;
        attempt = 0;
        setWsState('open');
      };

      ws.onmessage = (ev) => {
        if (!alive) return;
        try {
          const msg = JSON.parse(ev.data) as Record<string, unknown>;
          const t = String(msg.t || '');
          if (t === 'auth-required') {
            // URL 里没带 token（或服务端没拿到）时，用首包补一次
            const token = authToken();
            if (token && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ authToken: token }));
            } else {
              setLastWsError('未登录：缺少 AuthToken');
            }
            return;
          }
          if (t === 'turn') {
            const nextGame = (msg.game as GameSnapshot | undefined) ?? null;
            if (nextGame?.logs && nextGame.logs.length > 0) {
              setLogs((prev) => {
                const seen = new Set(prev.map((x) => `${x.seq ?? ''}|${x.t ?? ''}|${x.msg ?? x.text ?? ''}`));
                const merged = [...prev];
                for (const item of nextGame.logs) {
                  const sig = `${item.seq ?? ''}|${item.t ?? ''}|${item.msg ?? item.text ?? ''}`;
                  if (!seen.has(sig)) {
                    seen.add(sig);
                    merged.push(item);
                  }
                }
                return merged.slice(-240);
              });
            }
            setTurn({
              phase: String(msg.phase || ''),
              connected: Boolean(msg.connected),
              nick: String(msg.nick || ''),
              accountId: Number(msg.accountId || 0),
              roomStateText: String(msg.roomStateText || ''),
              waiting: Boolean(msg.waiting),
              note: String(msg.note || ''),
              options: Array.isArray(msg.options) ? (msg.options as ActionOption[]) : [],
              errors: Array.isArray(msg.errors) ? (msg.errors as Array<{ err?: number; msg?: string; t?: string }>) : [],
              game: nextGame,
            });
          } else if (t === 'rooms') {
            setRoomsResult({
              mode: Number(msg.mode || 4),
              list: Array.isArray(msg.roomList) ? (msg.roomList as LobbyRoomItem[]) : [],
            });
            if (Array.isArray(msg.options)) {
              setTurn((prev) => (prev ? { ...prev, options: msg.options as ActionOption[] } : prev));
            }
          } else if (t === 'error') {
            setLastWsError(String(msg.error || '操作失败'));
            if (Array.isArray(msg.options)) {
              setTurn((prev) => (prev ? { ...prev, options: msg.options as ActionOption[] } : prev));
            }
          } else if (t === 'ack' || t === 'ok') {
            setLastWsError('');
          }
        } catch {
          // ignore malformed keepalive
        }
      };

      ws.onclose = () => {
        if (!alive) return;
        setWsState('closed');
        const wait = Math.min(8000, 1000 * Math.pow(1.5, Math.min(attempt++, 5)));
        retryTimer = window.setTimeout(connect, wait);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      alive = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [sessionKey]);

  const sendWsCommand = useCallback(
    (idOrCmd: string) => {
      setLastWsError('');
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ id: idOrCmd }));
        return true;
      }
      api.aiCmd(sessionKey, idOrCmd).then((res) => {
        if (!res.ok) {
          setLastWsError(String(res.error || '指令执行失败'));
        }
      });
      return false;
    },
    [sessionKey],
  );

  return {
    wsState,
    turn,
    logs,
    lastWsError,
    setLastWsError,
    roomsResult,
    sendWsCommand,
  };
}
