import { useGameAudio } from '../components/GameAudio';
import profiles from '../shared/playerProfiles.json';
import { PlayerInfo } from '../components/PlayerInfo';
import { FightStage, useFightPresentation } from '../components/FightStage';
import { MarketPanel } from '../components/MarketPanel';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Play, RefreshCw, Send, Terminal } from 'lucide-react';
import { BoardCanvas, heroTitle } from '../components/BoardCanvas';
import { ReducedMotion, useArenaMotion } from '../shared/arenaMotion';
import { MatchArena, type ArenaPanel } from '../components/MatchArena';
import { authToken } from '../shared/auth';
import { TopNavShell } from '../components/TopNavShell';
import {
  CardDock,
  type DockCard,
  type DockSkill,
  type HeldCast,
  type TargetCandidateChip,
} from '../components/CardDock';
import type { MainAction, QuickAction } from '../components/TurnActions';
import { PveVote } from '../components/PveHud';
import { RelicContestPanel } from '../components/RelicContestPanel';
import { PendingPanel } from '../components/PendingPanel';
import { HeroPick } from '../components/HeroPick';
import { LiveLobby, RoomWait, Settlement } from '../components/RoomLobby';
import { isSettled } from '../shared/settlement';
import { RoomPhasePanel } from '../components/RoomPhasePanel';
import {
  api,
  useGameLive,
  type AbilitiesResponse,
  type AbilityCondition,
  type ActionOption,
  type CardCatalogEntry,
  type ChipEntry,
  type GameLogEntry,
  type GameSnapshot,
  type GamePlayerSnapshot,
  type HandCardSnapshot,
  type HeroCatalogEntry,
  type RoomOptionsResponse,
} from '../shared/api';
import { gateHref, playHref } from '../shared/links';
import {
  abilityCheck,
  abilityOfCard,
  abilityOfSkill,
  abilitySummary,
  abilityUseError,
  aimNodeIds,
  isPveMode,
  moveCandidates,
  nodeCandidates,
  presenceOk,
  relationName,
  resolveTargets,
  skillLeftCd,
  skillSetOf,
  targetUnits,
  unitCandidates, remoteChallenge,
  unitPickError,
  type AbilitySelection,
  type TargetUnit,
} from '../shared/abilities';
import {
  loadAssetManifest,
  loadBoardsCatalog,
  resolveBoardFromLiveOrPreview,
  sceneDisplayName,
  type AssetManifest,
  type BoardsCatalog,
} from '../shared/boardEngine';

const windowActions: Record<string, string> = {
  pursuit:'PursuitC2S', monsterPursuit:'MonsterPursuitC2S',
  move:'MoveC2S', choiceDirection:'ChoiceDirectionC2S',
  throwDice: 'ThrowDiceC2S', battleDice: 'BattleThrowDiceC2S', battleCard: 'BattleUseCardC2S',
  battleChoice: 'BattleChoiceC2S', askBattle: 'AskBattleC2S',
};

/**
 * 对局页（纯 React / SSE）。
 *
 * <p>数据链路和旧 Vue 版一致，**不再**走 AI 专用的 /api/web/ws：
 *  · 推送：GET /api/sse（只告诉「变了」）→ 去抖后拉 GET /api/game 拿完整快照；
 *  · 动作：POST /api/act（高层动作，网关按 pending 自动补 info.sn）；
 *  · 兜底：POST /api/send（原始协议，values 必须自带 info.sn）。
 *
 * <p>交互对齐官方客户端：点手牌只是「举起」，去棋盘点单位 / 地块选目标，
 * 最后按主圆钮「打出 / 释放」才真正发 UseEffectCardC2S。移动窗口里点方向箭头
 * 的格子直接发 MoveC2S / ChoiceDirectionC2S。
 */

const DEMO_PLAYERS: GamePlayerSnapshot[] = [
  {
    id: 1001,
    cureNum: 3,
    buffs: { a: { buffId: 201002, keepRound: 2 }, b: { buffId: 10002 } },
    slot: 0,
    heroId: 112,
    heroName: '璐璐',
    nodeId: 0,
    hp: 9,
    maxHp: 9,
    star: 0,
    gold: 12,
    attack: 2,
    defense: 2,
    hand: [
      { id: 1, cardId: 20008, name: '狂暴' },
      { id: 2, cardId: 21003, name: '加急加快' },
      { id: 3, cardId: 20006, name: '以毒攻毒' },
      { id: 4, cardId: 10002, name: '防御(中)' },
      { id: 5, cardId: 10001, name: '攻击(中)' },
      { id: 6, cardId: 21001, name: '轨道炮' },
    ],
  },
  {
    id: 1002,
    markNum: 2,
    buffs: { a: { buffId: 1030101, keepRound: 1 } },
    slot: 1,
    heroId: 103,
    heroName: '阿兰娜',
    nodeId: 8,
    hp: 9,
    maxHp: 9,
    star: 0,
    gold: 12,
    attack: 1,
    defense: 1,
    hand: [
      { id: 5, name: '狂暴' },
      { id: 6, name: '加急加快' },
      { id: 7, name: '攻击(中)' },
      { id: 8, name: '防御(大)' },
    ],
  },
  {
    id: 1003,
    energyNum: 5,
    slot: 2,
    heroId: 108,
    heroName: '米米',
    nodeId: 18,
    hp: 10,
    maxHp: 10,
    star: 0,
    gold: 12,
    attack: 2,
    defense: 1,
    hand: [
      { id: 9, name: '以毒攻毒' },
      { id: 10, name: '加急加快' },
      { id: 11, name: '攻击(特大)' },
      { id: 12, name: '防御(中)' },
    ],
  },
  {
    id: 1004,
    slot: 3,
    heroId: 102,
    heroName: '芬妮',
    nodeId: 28,
    hp: 9,
    maxHp: 9,
    star: 0,
    gold: 6,
    attack: 1,
    defense: 2,
    hand: [
      { id: 13, name: '轨道炮' },
      { id: 14, name: '汉堡' },
      { id: 15, name: '防御(大)' },
      { id: 16, name: '攻击(大)' },
    ],
  },
];

/** 描述里的 Unity 富文本标记（[color=#94FF46]、[Astral=Buff:...]、<img...>）原样显示会露标签 */
function cleanDesc(text?: string): string {
  return String(text || '')
    .replace(/\{(?:range|damage|stack)=([^{}]+)\}/gi, '$1')
    .replace(/\[\/?(?:color|Astral)[^\]]*\]/gi, '')
    .replace(/<img[^>]*>/gi, '');
}

/** 战斗牌的消耗：CardInfo.battleCost，卡表没这个字段时退回普通 cost */
function battleCostOfCard(c: HandCardSnapshot): number {
  const n = Number(c.battleCost ?? c.cost ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const PlayPage: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const [sessionKey,setSessionKey]=useState(()=>params.get('key') || '');
  const live=useGameLive(sessionKey);
  const [forcePreview,setForcePreview]=useState(()=>params.get('mode')==='preview');
  const [roomOptions, setRoomOptions] = useState<RoomOptionsResponse | null>(null);
  useEffect(()=>{
    api.getRoomOptions().then(res=>{if(res?.ok)setRoomOptions(res);}).catch(()=>{});
  },[sessionKey]);
  if (!forcePreview && !live.game?.roomId) {
    if (live.snapshot?.connected) return <LiveLobby key={sessionKey} sessionKey={sessionKey} live={live}
      options={roomOptions} back={()=>window.location.assign(gateHref(sessionKey))}/>;
    return <TopNavShell activeTab="play" sessionKey={sessionKey} onSessionChange={setSessionKey}
      wsState={live.sseState} linkKind="sse" connectedOnline={false}>
      <section className="xs-card" role="status">{!live.snapshot && !live.lastError ? '正在同步房间…' : live.lastError || '登录游戏后即可进入房间大厅。'}
        <a className="xs-btn" href={gateHref(sessionKey)}>返回联机设置</a></section>
    </TopNavShell>;
  }
  if (!forcePreview && live.game && isSettled(live.game)) {
    return <Settlement key={sessionKey+'-'+live.game.roomId} game={live.game} act={live.act}
      busy={live.busy} connected={!!live.snapshot?.connected} back={()=>window.location.assign(gateHref(sessionKey))}/>;
  }
  return <BoardPage {...{sessionKey,setSessionKey,live,forcePreview,setForcePreview,roomOptions}}/>;
};

function BoardPage({sessionKey,setSessionKey,live,forcePreview,setForcePreview,roomOptions}:{
  sessionKey:string;setSessionKey:(key:string)=>void;live:ReturnType<typeof useGameLive>;
  forcePreview:boolean;setForcePreview:(on:boolean)=>void;roomOptions:RoomOptionsResponse|null;
}) {
  const motion = useArenaMotion();
  const params = new URLSearchParams(window.location.search);
  const [previewScene,setPreviewScene]=useState(()=>params.get('scene')||'Map_023');
  const previewHero = params.get('hero');
  const previewId = previewHero === '130-max' ? '130' : previewHero;
  // Only decorate the local render snapshot. Never mutate live.game or outgoing actions.
  const [privateSkin, setPrivateSkin] = useState<{room:number; player:number; hero:number; item:number}>();
  const snapshotGame = useMemo(() => {
    const game = live.game;
    if (!game || !privateSkin || game.roomId !== privateSkin.room || game.myPlayerId !== privateSkin.player) return game;
    return {...game, players:game.players.map(p => p.id === privateSkin.player && p.heroId === privateSkin.hero
      ? {...p,useAdorn:privateSkin.item} : p)};
  }, [live.game,privateSkin]);
  useEffect(() => {
    const g = live.game;
    if (g && (!g.roomId || g.state < 10 || g.state > 25 || g.roomId !== privateSkin?.room ||
      (g.state === 10 && !g.players.some(p=>p.id===g.myPlayerId && p.heroAffirmed)))) setPrivateSkin(undefined);
  }, [live.game,privateSkin]);
  const logs = live.logs;
  const sseState = live.sseState;
  const busy = live.busy;
  const lastError = authToken() ? live.lastError : '';
  const liveAct = live.act;
  const liveSendRaw = live.sendRaw;
  const refresh = live.refresh;

  // ------------------------------------------------------------ 静态表
  const [catalog, setCatalog] = useState<BoardsCatalog | null>(null);
  const [manifest, setManifest] = useState<AssetManifest | null>(null);
  const [cardTable, setCardTable] = useState<Record<string, CardCatalogEntry> | null>(null);
  const [chips, setChips] = useState<Record<string, ChipEntry> | null>(null);
  const [abilities, setAbilities] = useState<AbilitiesResponse | null>(null);
  const [heroes, setHeroes] = useState<HeroCatalogEntry[] | null>(null);
  const [skillTable, setSkillTable] = useState<Record<string, { name?: string; cooldown?: number; heroId?: number }> | null>(null);
  const modes = roomOptions?.modes ?? null;

  useEffect(() => {
    loadBoardsCatalog().then(setCatalog);
    loadAssetManifest().then(setManifest);
    api.getCards().then((res) => { if (res?.ok) setCardTable(res.cards); }).catch(() => {});
    api.getChips().then((res) => { if (res?.ok) setChips(res.chips); }).catch(() => {});
    api.getAbilities().then((res) => setAbilities(res)).catch(() => {});
    api.getHeroes().then((res) => {
      if (!res?.ok) return;
      setHeroes(res.heroes || []);
      setSkillTable(res.skillTable || {});
    }).catch(() => {});

  }, []);

  // ------------------------------------------------------------ 提示条
  const [notice, setNotice] = useState('');
  const noticeTimer = useRef<number | undefined>(undefined);
  const toast = useCallback((msg: string) => {
    if (!msg) return;
    setNotice(msg);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 4200);
  }, []);
  useEffect(() => () => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
  }, []);

  const sendRaw = useCallback((proto: string, values: Record<string, unknown>) => {
    void liveSendRaw(proto, values).then((err) => { if (err) toast(err); });
  }, [liveSendRaw, toast]);

  // ------------------------------------------------------------ 预览 / 演示
  const hasLiveBoard = Boolean(
    snapshotGame && ((snapshotGame.lands?.length || 0) > 0 || Object.keys(snapshotGame.mapNodes || {}).length > 0),
  );
  const inLiveRoom = Boolean(snapshotGame && snapshotGame.roomId > 0);
  const isPreviewMode = forcePreview || (!hasLiveBoard && !inLiveRoom);
  const inMatch = !isPreviewMode && Number(snapshotGame?.state || 0) === 25;

  const [demoStep, setDemoStep] = useState(0);
  const [demoLastMove, setDemoLastMove] = useState<GameSnapshot['lastMove']>(null);
  const [demoDice, setDemoDice] = useState<GameSnapshot['lastDice']>(null);
  const [rolling, setRolling] = useState(false);
  const demoTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(demoTimer.current), []);
  const [demoPlayers, setDemoPlayers] = useState<GamePlayerSnapshot[]>(DEMO_PLAYERS);
  const [demoLogs, setDemoLogs] = useState<GameLogEntry[]>([
    { seq: 1, t: 'init', msg: '游戏开始 · 异变图书馆（官方地格拓扑演示）' },
  ]);

  const board = useMemo(
    () => resolveBoardFromLiveOrPreview(catalog, isPreviewMode ? null : snapshotGame, previewScene),
    [catalog, isPreviewMode, snapshotGame, previewScene],
  );

  // 部分地图只有地块列表。用已匹配的地图补齐缺失的邻接表，移动和技能距离共用这一份。
  const liveGame = useMemo(() => {
    if (!snapshotGame || isPreviewMode || !hasLiveBoard || board?.layoutMode !== 'official_grid') return snapshotGame;
    const graph = { ...snapshotGame.mapGraph };
    const missing = new Map<number, Set<number>>();
    for (const [a, b] of board.edges) {
      for (const [from, to] of [[a, b], [b, a]]) {
        if (graph[from]?.length) continue;
        if (!missing.has(from)) missing.set(from, new Set());
        missing.get(from)!.add(to);
      }
    }
    for (const [id, neighbors] of missing) graph[id] = [...neighbors];
    return missing.size ? { ...snapshotGame, mapGraph: graph } : snapshotGame;
  }, [snapshotGame, isPreviewMode, hasLiveBoard, board]);

  const rejection = liveGame?.lastError;
  const previousRoom = useRef<number | undefined>(undefined);
  const rejectionCode = rejection?.err ?? rejection?.code;
  useEffect(() => {
    const sameRoom = previousRoom.current === liveGame?.roomId;
    previousRoom.current = liveGame?.roomId;
    if (!sameRoom || !inMatch || !rejectionCode) return;
    toast(rejectionCode === 11058 ? '当前无法使用这张牌，请确认距离和目标' :
      `操作未生效 · ${rejection?.msg || '错误码 ' + rejectionCode}`);
  }, [rejection?.t, rejectionCode, rejection?.msg, liveGame?.roomId, inMatch, toast]);

  // 切换预览地图时把演示棋子挪到该图的合法出生点
  useEffect(() => {
    if (!isPreviewMode || !board || board.nodes.length === 0) return;
    const nodeIds = board.nodes.map((n) => n.id);
    const spawns = board.nodes.filter((n) => n.type === 1).sort((a, b) => (a.spawn ?? 0) - (b.spawn ?? 0)).map((n) => n.id);
    setDemoPlayers(
      DEMO_PLAYERS.map((p, idx) => ({
        ...p,
        ...(idx === 0 && previewId && Object.hasOwn(profiles, previewId)
          ? { heroId: Number(previewId), heroName: profiles[previewId as keyof typeof profiles].name,
              useAdorn: previewHero === '130-max' ? 100130002 : undefined }
          : {}),
        nodeId: spawns[idx] ?? nodeIds[Math.min(idx * 8, nodeIds.length - 1)] ?? 0,
      })),
    );
    clearTimeout(demoTimer.current);
    setRolling(false);
    setDemoDice(null);
    setDemoLastMove(null);
    setDemoStep(0);
    setDemoLogs([{ seq: 1, t: 'init', msg: `已加载官方地图：${board.mapTitle}（${board.nodes.length} 格）` }]);
  }, [isPreviewMode, board?.sceneKey, previewHero, previewId]);

  const sceneOptions = useMemo(() => {
    if (!catalog) return [];
    return Object.keys(catalog.scenes)
      .sort()
      .map((key) => ({ key, label: sceneDisplayName(catalog, key) }));
  }, [catalog]);

  function demoRoll() {
    if (rolling || !board || board.nodes.length === 0) return;
    const actorIdx = demoStep % demoPlayers.length;
    const actor = demoPlayers[actorIdx];
    const roll = Math.floor(Math.random() * 6) + 1;
    const fromId = actor.nodeId ?? board.nodes[0].id;
    const nodeIds: number[] = [];
    let current = fromId;
    let previous = actor.backNodeId;
    for (let i = 0; i < roll; i++) {
      const neighbors = board.edges.flatMap(([a,b]) => a === current ? [b] : b === current ? [a] : []);
      const next = neighbors.find(id => id !== previous) ?? neighbors[0];
      if (next == null) break;
      previous = current;
      current = next;
      nodeIds.push(current);
    }
    const nextNode = board.nodes.find(n => n.id === current);
    if (!nextNode || !nodeIds.length) return;
    setRolling(true);
    setDemoDice({ seq: demoStep + 1, playerId: actor.id, point: roll, vals: [roll] });
    setDemoPlayers(prev => prev.map((p,i) => i === actorIdx ? { ...p, nodeId: current, backNodeId: previous } : p));
    setDemoLastMove({ seq: demoStep + 1, remaining: 0, playerId: actor.id, from: fromId, to: current, nodeIds });
    demoTimer.current = window.setTimeout(() => {
      toast(`${actor.heroName} 掷出 ${roll} 点，抵达${nextNode.label}`);
      setDemoStep(s => s + 1);
      setRolling(false);
    }, motion.reduced ? 100 : 1180 + nodeIds.length * 240);
    setDemoLogs((prev) => [
      ...prev.slice(-60),
      {
        seq: prev.length + 1,
        t: 'dice',
        msg: `P${actorIdx + 1} ${actor.heroName} 掷出 ${roll} 点：格 #${fromId} → 格 #${nextNode.id}（${nextNode.label}）`,
      },
    ]);
  }

  // ------------------------------------------------------------ 我的快照
  const mePlayer = useMemo<GamePlayerSnapshot | null>(() => {
    const players = liveGame?.players || [];
    return players.find((p) => p.id === liveGame?.myPlayerId) || players.find((p) => p.isSelf) || null;
  }, [liveGame]);

  const myId = Number(liveGame?.myPlayerId || mePlayer?.id || 0);
  const pve = useMemo(() => isPveMode(liveGame, modes), [liveGame, modes]);
  const allUnits = useMemo(() => targetUnits(liveGame), [liveGame]);
  const myActions = useMemo(
    () => (liveGame?.pending || []).filter((a) => (a.isMine != null ? a.isMine : (!a.playerId || a.playerId === myId))),
    [liveGame, myId],
  );
  // HTTP 返回成功时 SSE 可能仍在显示上一个操作窗口。用协议和 sn 绑定点击，
  // 同一窗口避免重复发送，新一张战斗牌有新 sn，可以立即操作。
  const lastSubmission = useRef<{key: string; at: number} | null>(null);
  const act = useCallback((body: Record<string, unknown>) => {
    const proto = windowActions[String(body.action)];
    let submission: typeof lastSubmission.current = null;
    if (proto) {
      const sn = myActions.find(a => a.name === proto)?.sn;
      if (!sn || (body.expectedSn != null && Number(body.expectedSn) !== Number(sn))) {
        toast('操作阶段已变化，请按当前提示操作');
        return;
      }
      const key = [liveGame?.roomId, myId, proto, sn].join(':');
      const at = Date.now();
      if (lastSubmission.current?.key === key && at - lastSubmission.current.at < 2500) return;
      lastSubmission.current = submission = {key, at};
      body = {...body, expectedSn:sn};
    }
    void liveAct(body).then(err => {
      if (!err) return;
      if (submission && lastSubmission.current === submission) lastSubmission.current = null;
      toast(err);
    });
  }, [liveAct, toast, myActions, myId, liveGame?.roomId]);
  const has = useCallback((name: string) => myActions.some((a) => a.name === name), [myActions]);

  const handCards = useMemo(() => mePlayer?.cards || [], [mePlayer]);
  const handLimit = Number(liveGame?.cardInHandLimit || 0);

  const cardNameOf = (cardId?: number): string => {
    return cardTable?.[String(cardId)]?.name || manifest?.cardNames[String(cardId)]?.name || '';
  };
  const cardTypeOf = (cardId?: number): number => {
    return Number(cardTable?.[String(cardId)]?.cardType || manifest?.cardNames[String(cardId)]?.type || 0);
  };
  const skillNameOf = (sid: number): string => skillTable?.[String(sid)]?.name || '';
  const skillMaxCd = (sid: number): number => Number(skillTable?.[String(sid)]?.cooldown || 0) || 0;
  const unitNameOf = (id: number): string => {
    const u = allUnits.find((x) => x.id === id);
    return u ? `${u.name}${u.monster ? '（怪）' : ''}` : `#${id}`;
  };

  // ------------------------------------------------------------ 用牌 / 战斗窗口
  const castWin = myActions.find((a) => a.name === 'UseEffectCardC2S') || null;
  const castData = (castWin?.data || {}) as {
    cardId?: number;
    notUseSkill?: boolean;
    notMove?: boolean;
    canUseCardIds?: number[];
  };
  const castOpen = castWin != null && Number(castData.cardId ?? 0) === 0;
  const noSkill = Boolean(castData.notUseSkill);

  const battleWin = myActions.find((a) => a.name === 'BattleUseCardC2S') || null;
  const battleSide = useMemo<'attacker' | 'defender' | ''>(() => {
    const bt = liveGame?.battle;
    if (!bt || !myId) return '';
    if (Number(bt.attacker?.playerId || 0) === myId) return 'attacker';
    if (Number(bt.defender?.playerId || 0) === myId) return 'defender';
    return '';
  }, [liveGame, myId]);
  const battleCardUsed = (() => {
    const bt = liveGame?.battle;
    if (!bt || !myId) return false;
    return Boolean((bt.cardUseState || {})[String(myId)]);
  })();
  const battleView = Boolean(battleWin && battleSide);
  const myBattleRole = useMemo<Record<string, unknown>>(() => {
    const bt = liveGame?.battle;
    if (!bt || !myId) return {};
    for (const side of ['attacker', 'defender'] as const) {
      const role = bt[side];
      if (role && Number(role.playerId || 0) === myId) return role as Record<string, unknown>;
    }
    return {};
  }, [liveGame, myId]);
  const battlePointLimit = useMemo(() => {
    const maxCost = Number(myBattleRole.maxCost ?? 0);
    if (maxCost > 0) return maxCost;
    const heroKey = String(Number(mePlayer?.heroId || 0));
    const rawLv = Number((liveGame?.pveRoles || {})[heroKey]?.pveLevel || 0);
    const lv = Number.isFinite(rawLv) ? Math.max(0, Math.min(3, rawLv)) : 0;
    return 3 + lv;
  }, [myBattleRole, liveGame, mePlayer]);
  // BattleRole.cost 是「剩余点数」而不是「已用点数」；cost=0 时 protobuf 会省字段
  const battlePointLeft = useMemo(() => {
    const raw = myBattleRole.cost;
    if (raw != null && Number.isFinite(Number(raw))) return Math.max(0, Math.min(battlePointLimit, Number(raw)));
    const used = Array.isArray(myBattleRole.useCards) ? myBattleRole.useCards : [];
    return used.length > 0 ? 0 : battlePointLimit;
  }, [myBattleRole, battlePointLimit]);
  const battlePointText = pve ? `剩 ${battlePointLeft}/${battlePointLimit} 点` : '';
  const canBattlePlay = battleView && (pve ? battlePointLeft > 0 : !battleCardUsed);
  const battleType = battleSide === 'attacker' ? 1 : battleSide === 'defender' ? 2 : 0;
  const battleCards = useMemo(() => {
    if (!battleType) return [];
    const typed = handCards.filter((c) => cardTypeOf(c.cardId) === battleType);
    // 卡表没加载（全是 0）时不能把牌藏光，否则一张都打不出
    if (!typed.length && handCards.length && handCards.every((c) => !cardTypeOf(c.cardId))) return handCards;
    return typed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battleType, handCards, cardTable, manifest]);
  const battleHintText = (() => {
    if (!battleSide) return '';
    const what = battleSide === 'attacker' ? '攻击牌' : '防御牌';
    if (pve) {
      if (battlePointLeft <= 0) return '本场战斗资源点数已用完：按「出牌完毕」推进';
      return `战斗出牌（${battlePointText}）：点一张${what}再按「打出」就能继续出，打完按「出牌完毕」`;
    }
    if (!canBattlePlay) return '本场已出过牌：按「出牌完毕」推进战斗';
    return `战斗出牌：点一张${what}，再按「打出」；也可以直接按「出牌完毕」`;
  })();

  // ------------------------------------------------------------ 选中（举起 / 目标）
  const [heldCardUid, setHeldCardUid] = useState(0);
  const [heldSkillId, setHeldSkillId] = useState(0);
  const [pick, setPick] = useState<AbilitySelection>({ targets: [], targetNodes: [] });
  const [directionBreak, setDirectionBreak] = useState(false);
  const submittedMove = useRef<string>("");
  const [detailId, setDetailId] = useState<number>();
  const [panel, setPanel] = useState<ArenaPanel | null>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const [quickCast, setQuickCast] = useState<boolean>(() => {
    try {
      return localStorage.getItem('xs_quick_cast') !== '0';
    } catch {
      return true;
    }
  });
  const toggleQuickCast = useCallback(() => {
    setQuickCast((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('xs_quick_cast', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const pickedUnits = pick.targets;
  const pickedNodes = pick.targetNodes;

  const shadows = useMemo(() => Object.entries(liveGame?.shadowTiles ?? {}).flatMap(([node, rows]) =>
    rows.map(row => ({ ...row, node: Number(node) }))), [liveGame?.shadowTiles]);
  const [shadowUid, setShadowUid] = useState('');
  const selectedShadow = shadows.find(row => row.uid === shadowUid);
  const [skillCards, setSkillCards] = useState<number[]>([]);
  const clearTargets = useCallback(() => {
    setShadowUid('');
    setSkillCards([]);
    setPick({ targets: [], targetNodes: [] });
  }, []);
  const clearSelection = useCallback(() => {
    setHeldCardUid(0);
    setHeldSkillId(0);
    clearTargets();
  }, [clearTargets]);

  /** 点一格：地块 + 格上单位一起选；再点同一格整体取消（对齐旧 Vue store 的语义） */
  const toggleNodeTargets = useCallback((node: number, unitIds: number[] = [], withNode = true) => {
    const ids = unitIds.map(Number).filter(Boolean);
    setPick((prev) => {
      const hasNode = withNode && prev.targetNodes.includes(node);
      const allUnits = ids.length > 0 && ids.every((u) => prev.targets.includes(u));
      if (hasNode || allUnits) {
        return {
          targetNodes: withNode ? prev.targetNodes.filter((n) => n !== node) : prev.targetNodes,
          targets: ids.length ? prev.targets.filter((t) => !ids.includes(t)) : prev.targets,
        };
      }
      const targetNodes = withNode && !hasNode ? [...prev.targetNodes, node] : prev.targetNodes;
      const targets = [...prev.targets];
      ids.forEach((u) => { if (!targets.includes(u)) targets.push(u); });
      return { targetNodes, targets };
    });
  }, []);

  // 换房 / 换窗口：旧选择自动失效
  useEffect(() => { clearSelection(); }, [liveGame?.roomId, clearSelection]);
  useEffect(() => {
    if (!castOpen && !battleView) clearSelection();
  }, [castOpen, battleView, clearSelection]);

  const heldCard = handCards.find((c) => Number(c.uniqueId) === heldCardUid) || null;

  const [sentSkillSn, setSentSkillSn] = useState<number>();
  useEffect(() => {
    setSentSkillSn(undefined);
    clearSelection();
  }, [castWin?.sn, liveGame?.roomId, clearSelection]);

  // 技能球：PVE / PVP 两套 id（拿错会被服务端回 11065）
  const dockSkills: DockSkill[] = (() => {
    if (isPreviewMode) {
      const hero = profiles[String(demoPlayers[0].heroId) as keyof typeof profiles];
      const list = params.get('pve') === '1' && hero?.pveSkills?.length ? hero.pveSkills : hero?.skills;
      return (list || []).map((s, i) => ({
        sid: s.id, name: s.name, description: cleanDesc(s.description), max: s.cooldown || 0,
        left: 0, active: i === 0, usable: false, why: '试玩仅展示技能',
      }));
    }
    const set = skillSetOf(heroes, liveGame, mePlayer?.heroId, pve, mePlayer);
    const activeId = Number(mePlayer?.activeSkillId || 0) || set.activeSkillId;
    return set.skills
      .map((s) => Number(s.id))
      .filter(Boolean)
      .map((sid) => {
        const max = skillMaxCd(sid);
        const left = skillLeftCd(mePlayer, sid);
        const ab = abilityOfSkill(abilities, sid);
        const abWhy = abilityUseError(ab, pve);
        let why = '';
        if (sid !== activeId) why = '被动技能，自动生效';
        else if (left > 0) why = `冷却还剩 ${left} 回合`;
        else if (!castOpen || !castWin?.sn || battleView || !liveGame || !inMatch) why = '等待自己的出牌阶段';
        else if (sentSkillSn === castWin.sn) why = '技能已提交';
        else if (noSkill) why = '本回合无法发动技能';
        else if (abWhy) why = abWhy;
        else if ((sid === 11101 || sid === 11102) && !shadows.length) why = '场上还没有影子';
        else if (ab?.cardSelect && handCards.length < ab.cardSelect.min) why = '发动技能所需的手牌不足';
        else if (ab?.presence && !presenceOk(ab.presence, liveGame, pve, myId)) why = '范围内缺少可用目标';
        else if (ab?.units && ab.units.min > unitCandidates(ab, liveGame, pve, myId).length) why = '可选角色不足';
        else if (ab?.nodes && ab.nodes.min > nodeCandidates(ab, liveGame, myId).length) why = '可选地块不足';
        return {
          sid,
          name: skillNameOf(sid) || `技能 #${sid}`,
          description: cleanDesc(ab?.desc),
          max,
          left,
          active: activeId === sid,
          usable: !why,
          why,
        };
      });
  })();
  const heldSkillRow = dockSkills.find((s) => s.sid === heldSkillId) || null;

  useEffect(() => {
    if (heldSkillId && !heldSkillRow?.usable) clearSelection();
  }, [heldSkillId, heldSkillRow?.usable, clearSelection]);

  const attackOrDefense = (cardId?: number) => [1, 2].includes(cardTypeOf(cardId));
  const skillCardRule = heldSkillRow?.sid === 11903 && handCards.some(c => attackOrDefense(c.cardId))
    ? { min: 0, max: 1 }
    : abilityOfSkill(abilities, heldSkillId)?.cardSelect;
  const skillCardError = skillCardRule && skillCards.length < skillCardRule.min
    ? `还需选择 ${skillCardRule.min - skillCards.length} 张手牌` : '';

  // 选中的卡 / 技能对应的释放条件（战斗里不按卡表条件拦）
  const activeAb: AbilityCondition | null = heldCard && !battleView
    ? abilityOfCard(abilities, heldCard.cardId)
    : heldSkillRow
      ? abilityOfSkill(abilities, heldSkillRow.sid)
      : null;

  const legalNodeIds = activeAb && liveGame ? new Set(nodeCandidates(activeAb, liveGame, myId)) : new Set<number>();
  const legalUnitIds = activeAb && liveGame
    ? new Set(unitCandidates(activeAb, liveGame, pve, myId).map((u) => u.id))
    : new Set<number>();
  const highlightNodes = activeAb && liveGame
    ? new Set(aimNodeIds(activeAb, liveGame, pve, myId))
    : new Set<number>();

  useEffect(() => {
    if (heldCardUid && !heldCard) setHeldCardUid(0);
  }, [heldCardUid, heldCard]);

  // ------------------------------------------------------------ 移动窗口
  const movePending = myActions.find((a) => a.name === 'MoveC2S' || a.name === 'ChoiceDirectionC2S') || null;
  const moveData = movePending?.data as { direction?: number; forceDir?: boolean } | undefined;
  const walking = movePending?.name === 'MoveC2S';
  const allowBack = walking ? Boolean(moveData?.forceDir) : directionBreak;
  const preset = walking ? null : moveData?.direction;
  const moveCands = useMemo(
    () => movePending && liveGame ? moveCandidates(liveGame, mePlayer, preset, allowBack) : [],
    [movePending, liveGame, mePlayer, preset, allowBack],
  );
  useEffect(() => {
    if (!inMatch || busy || battleView || rejectionCode === 11023 || !walking || !movePending?.sn || !liveGame ||
        !myId || !(movePending.isMine ?? movePending.playerId === myId) || mePlayer?.nodeId == null ||
        moveCands.length !== 1) return;
    const node = mePlayer.nodeId;
    const direction = moveCands[0];
    const graph = liveGame.mapGraph;
    if (!graph?.[node]?.includes(direction) && !graph?.[direction]?.includes(node)) return;
    const key = [liveGame.roomId, myId, movePending.sn].join('/');
    if (submittedMove.current === key) return;
    submittedMove.current = key;
    act({ action: 'move', direction, expectedSn: movePending.sn });
  }, [inMatch, busy, battleView, rejectionCode, walking, movePending, liveGame, myId, mePlayer, moveCands, act]);
  const hasMoveWindow = Boolean(movePending);
  useEffect(() => {
    if (!hasMoveWindow) {
      setDirectionBreak(false);
      submittedMove.current = "";
    }
  }, [hasMoveWindow]);

  // ------------------------------------------------------------ 棋盘点击分发
  function pickWhy(ab: AbilityCondition, units: TargetUnit[]): string {
    if (ab.presence && liveGame && !presenceOk(ab.presence, liveGame, pve, myId)) {
      return `${ab.name}：需要 ${ab.presence.range} 格内有${relationName(ab.presence.relation, pve)}`;
    }
    if (ab.units && ab.units.max !== 0) {
      if (!units.length) return `${ab.name}：这一格没有可选的${relationName(ab.units.relation, pve)}`;
      return unitPickError(ab, units[0], liveGame!, pve, myId) || `${ab.name}：这里的单位不能选`;
    }
    if (ab.nodes) {
      return `${ab.name}：${ab.nodes.land === 'buildable'
        ? '这一格没有建筑槽位，只能放在可建造地块上'
        : `这个地块不能作为目标${ab.range != null ? `（${ab.range} 格内）` : ''}`}`;
    }
    return `${ab.name}：不需要选目标，直接按「打出 / 释放」`;
  }

  function onNodeClick(node: number) {
    if (isPreviewMode || !liveGame) return;
    const units = allUnits.filter((u) => Number(u.nodeId) === node && !u.dead);

    if (movePending) {
      const isCand = moveCands.includes(node);
      if (isCand) {
        act({
          expectedSn: movePending.sn, action: movePending.name === 'ChoiceDirectionC2S' ? 'choiceDirection' : 'move',
          direction: node,
        });
        return;
      }
      if (units.length) {
        toggleNodeTargets(node, units.map((u) => u.id));
        return;
      }
      toast('请点击角色旁的方向箭头');
      return;
    }

    if (heldSkillId === 11102) {
      const matches = shadows.filter(shadow => shadow.node === node);
      if (matches.length === 1) chooseShadow(matches[0].uid);
      else toast(matches.length ? '此格有多个影子，请在下方选择编号' : '请选择带有影子的地块');
      return;
    }
    const ab = activeAb;
    if (ab && ab.use === 'normal') {
      const wantsNode = Boolean(ab.nodes);
      const wantsUnit = Boolean(ab.units) && ab.units!.max !== 0;
      const nodeOk = wantsNode && legalNodeIds.has(node);
      const allowed = wantsUnit ? units.filter((u) => legalUnitIds.has(u.id)) : [];
      if (!nodeOk && !allowed.length) {
        toast(pickWhy(ab, units));
        return;
      }
      // 单目标一键直出：点中唯一合法单位或地块时直接发出，省去折返再点「打出」
      const isSingleUnit = wantsUnit && !wantsNode && ab.units!.min === 1 && ab.units!.max === 1 && allowed.length === 1;
      const isSingleNode = wantsNode && !wantsUnit && ab.nodes!.min === 1 && ab.nodes!.max === 1 && nodeOk;
      if (quickCast && !skillCardRule && isSingleUnit && !remoteChallenge(heldSkillId)) {
        releaseSelected({ targets: [allowed[0].id], targetNodes: [] });
        return;
      }
      if (quickCast && isSingleNode) {
        releaseSelected({ targets: [], targetNodes: [node] });
        return;
      }
      // 同时满足地块和单位就两块都收；只满足一边就只收那一边
      toggleNodeTargets(node, allowed.map((u) => u.id), nodeOk);
      return;
    }
    // 没举牌（待处理协议选目标 / 转账）：地块 + 格上单位一起选
    toggleNodeTargets(node, units.map((u) => u.id));
  }

  // ------------------------------------------------------------ 出牌 / 战斗出牌
  function playBattleCard(c: HandCardSnapshot) {
    if (!battleView) { toast('现在不是战斗出牌窗口：等服务端下发 BattleUseCardC2S'); return; }
    if (!canBattlePlay) {
      toast(pve ? '本场战斗资源点数已用完：按「出牌完毕」推进' : '本场战斗你已经出过牌：按「出牌完毕」推进');
      return;
    }
    if (!battleCards.some((x) => Number(x.uniqueId) === Number(c.uniqueId))) {
      toast(battleSide === 'attacker' ? '攻击时只能打攻击牌' : '被攻击时只能打防御牌');
      return;
    }
    if (pve) {
      const need = battleCostOfCard(c);
      if (need > battlePointLeft) {
        toast(`${c.name || cardNameOf(c.cardId) || '这张牌'} 要 ${need} 点，本场只剩 ${battlePointLeft} 点`);
        return;
      }
    }
    act({ action: 'battleCard', expectedSn: battleWin?.sn, cardUid: Number(c.uniqueId || 0) });
    clearSelection();
  }

  function finishBattleCards() {
    if (!battleView) { toast('现在不是战斗出牌窗口'); return; }
    act({ action: 'battleCard', expectedSn: battleWin?.sn, cardUid: 0 });
    clearSelection();
  }

  /**
   * 发出当前选中（卡或技能）。
   *
   * <p>三份目标都带上：单位 targetIds + 地块 targetNodeIds + 建筑槽位
   * targetBuildingGuids，读哪份由服务端决定，空数组不会序列化。
   */
  function releaseSelected(overridePick?: AbilitySelection) {
    if (!liveGame) return;
    const usePick = overridePick ?? pick;
    if (heldCard) {
      if (battleView) { playBattleCard(heldCard); return; }
      const ab = abilityOfCard(abilities, heldCard.cardId);
      const chk = abilityCheck(ab, liveGame, pve, myId, usePick);
      if (!chk.ok) { toast(chk.reason); return; }
      const t = resolveTargets(ab, liveGame, pve, myId, usePick);
      act({
        action: 'useEffectCard',
        cardId: Number(heldCard.cardId || 0),
        // cardUniqueIds 指定手牌里的哪一张（同名卡可能有多张）
        cardUniqueIds: [Number(heldCard.uniqueId || 0)],
        targetIds: t.targetIds,
        targetNodeIds: t.targetNodeIds,
        targetBuildingGuids: t.targetBuildingGuids,
      });
      // 方向抉择 / 定向加速：下一次移动允许选来路
      if (ab?.directionBreakBacktrack) setDirectionBreak(true);
      clearSelection();
      return;
    }
    if (heldSkillRow) castSkill(heldSkillRow, usePick);
  }

  function chooseShadow(uid: string) {
    if (!heldSkillRow || heldSkillRow.sid !== 11102 || busy) return;
    if (quickCast) castSkill(heldSkillRow, { targets: [], targetNodes: [] }, uid);
    else setShadowUid(current => current === uid ? '' : uid);
  }

  function castSkill(skill: DockSkill, selection: AbilitySelection, uid = shadowUid) {
    if (!liveGame || !skill.usable || busy || !castWin?.sn) return;
    if (skill.sid === 11102 && !shadows.some(shadow => shadow.uid === uid)) {
      toast('请选择一个仍在场的影子');
      return;
    }
    const ab = abilityOfSkill(abilities, skill.sid);
    const check = abilityCheck(ab, liveGame, pve, myId, selection);
    if (!check.ok) { toast(check.reason); return; }
    if (heldSkillRow && skillCardError) { toast(skillCardError); return; }
    const targets = resolveTargets(ab, liveGame, pve, myId, selection);
    const sn = castWin.sn;
    setSentSkillSn(sn);
    clearSelection();
    void liveAct({
      action: 'useEffectCard', useSkill: true, skillId: skill.sid, expectedSn: sn,
      targetIds: targets.targetIds, targetNodeIds: targets.targetNodeIds,
      targetBuildingGuids: targets.targetBuildingGuids,
      ...(skill.sid === 11102 ? { landBuffUniqueIds: [uid] } : {}),
      cardUniqueIds: skillCardRule && heldSkillRow ? skillCards : [],
    }).then(error => {
      if (!error) return;
      setSentSkillSn(current => current === sn ? undefined : current);
      toast(error);
    });
  }

  /** 点手牌：没选 → 举起；已选同一张 → 直接打出；已选别的 → 换这张 */
  function pickCard(uid: number) {
    if (heldSkillRow && skillCardRule) {
      setSkillCards(prev => prev.includes(uid) ? prev.filter(id => id !== uid)
        : skillCardRule.max === 1 ? [uid]
        : skillCardRule.max != null && prev.length >= skillCardRule.max ? prev : [...prev, uid]);
      return;
    }
    const c = handCards.find((x) => Number(x.uniqueId) === uid);
    if (!c) return;
    if (battleView) {
      if (!canBattlePlay) {
        toast(pve ? '本场战斗资源点数已用完：按「出牌完毕」推进' : '本场战斗你已经出过牌：按「出牌完毕」推进');
        return;
      }
      if (!battleCards.some((x) => Number(x.uniqueId) === uid)) {
        toast(battleSide === 'attacker' ? '攻击时只能打攻击牌' : '被攻击时只能打防御牌');
        return;
      }
      if (pve && battleCostOfCard(c) > battlePointLeft) {
        toast(`${c.name || '这张牌'} 要 ${battleCostOfCard(c)} 点，本场只剩 ${battlePointLeft} 点`);
        return;
      }
      if (heldCardUid === uid) { playBattleCard(c); return; }
      setHeldSkillId(0);
      setHeldCardUid(uid);
      return;
    }
    if (!castOpen) { toast('现在不是出牌窗口：等服务端下发 UseEffectCardC2S'); return; }
    const ab = abilityOfCard(abilities, c.cardId);
    const why = abilityUseError(ab, pve);
    if (why) { toast(`${ab?.name || c.name || '这张牌'}：${why}`); return; }
    if (heldCardUid === uid) { releaseSelected(); return; }
    setHeldSkillId(0);
    setHeldCardUid(uid);
    clearTargets();
  }

  function pickSkill(sid: number) {
    const skill = dockSkills.find(s => s.sid === sid && s.active);
    if (!skill || busy) return;
    if (!skill.usable) { toast(skill.why); return; }
    const ab = abilityOfSkill(abilities, sid);
    // 仅已知无需选择的技能直接发动。未知或特殊技能保留确认步骤。
    const needsPicker = sid === 11102 || (sid === 11903 && handCards.some(c => attackOrDefense(c.cardId)));
    if (!needsPicker && ab?.use === 'normal' && !ab.extra && !ab.cardSelect &&
        (!ab.units || ab.units.max === 0) && (!ab.nodes || ab.nodes.max === 0)) {
      castSkill(skill, { targets: [], targetNodes: [] });
      return;
    }
    setHeldCardUid(0);
    setHeldSkillId(sid);
    clearTargets();
  }

  // ------------------------------------------------------------ 手牌 / 技能的展示模型
  const dockCards: DockCard[] = battleView
    ? battleCards.map((c) => {
        const uid = Number(c.uniqueId || 0);
        const cost = battleCostOfCard(c);
        const afford = !pve || cost <= battlePointLeft;
        const playable = canBattlePlay && afford;
        return {
          uid,
          cardId: Number(c.cardId || 0),
          name: c.name || cardNameOf(c.cardId) || `卡 #${c.cardId ?? uid}`,
          cost,
          description: cleanDesc(c.description) || cleanDesc(cardTable?.[String(c.cardId || '')]?.description),
          cardType: cardTypeOf(c.cardId),
          temp: Boolean(c.temp),
          playable,
          reason: !canBattlePlay
            ? (pve ? '本场战斗资源点数已用完：按「出牌完毕」推进' : '本场已出过牌：按「出牌完毕」推进')
            : `这张牌要 ${cost} 点，本场只剩 ${battlePointLeft} 点`,
          needsTarget: false,
        };
      })
    : handCards.map((c) => {
        const uid = Number(c.uniqueId || 0);
        const ab = abilityOfCard(abilities, c.cardId);
        const why = abilityUseError(ab, pve);
        const noTargets = liveGame && ab?.use === 'normal' && ab.units && ab.units.min > 0
          && unitCandidates(ab, liveGame, pve, myId).length < ab.units.min;
        const reason = !castOpen ? '进入用牌阶段后即可选牌' : why ||
          (noTargets ? '范围内没有足够的可选目标' : '');
        return {
          uid,
          cardId: Number(c.cardId || 0),
          name: c.name || cardNameOf(c.cardId) || `卡 #${c.cardId ?? uid}`,
          cost: Number(c.cost || manifest?.cardNames[String(c.cardId)]?.cost || 0),
          description: cleanDesc(c.description) || cleanDesc(cardTable?.[String(c.cardId || '')]?.description),
          cardType: cardTypeOf(c.cardId),
          temp: Boolean(c.temp),
          selectedForSkill: !!skillCardRule && skillCards.includes(uid),
          playable: skillCardRule ? heldSkillId !== 11903 || attackOrDefense(c.cardId) : castOpen && !reason,
          reason,
          needsTarget: Boolean(ab && ((ab.units && ab.units.max !== 0) || ab.nodes)),
        };
      });

  const isSingleTargetAb = Boolean(
    activeAb && !skillCardRule &&
      activeAb.use === 'normal' &&
      ((activeAb.units && activeAb.units.min === 1 && activeAb.units.max === 1 && !activeAb.nodes) ||
        (activeAb.nodes && activeAb.nodes.min === 1 && activeAb.nodes.max === 1 && (!activeAb.units || activeAb.units.max === 0))),
  );

  // 快捷目标与棋盘、左侧玩家栏共用同一批候选。
  const targetCandidates: TargetCandidateChip[] = useMemo(() => {
    if (heldSkillId === 11102) return shadows.map((shadow, i) => ({
      kind: 'node' as const, id: shadow.node, shadowUid: shadow.uid,
      label: `影子 ${shadow.index || i + 1} · #${shadow.node}`,
      sub: shadow.rounds > 0 ? `剩 ${shadow.rounds} 回合` : undefined,
      picked: shadow.uid === shadowUid,
    }));
    if (!activeAb || activeAb.use !== 'normal' || !liveGame) return [];
    const out: TargetCandidateChip[] = [];
    const wantsUnit = Boolean(activeAb.units) && activeAb.units!.max !== 0;
    const wantsNode = Boolean(activeAb.nodes);
    if (wantsUnit) {
      for (const p of liveGame.players || []) {
        if (!legalUnitIds.has(p.id)) continue;
        const slotNum = typeof p.slot === 'number' ? p.slot + 1 : 1;
        const hName = heroTitle(manifest, p.heroId, p.heroName || p.nick);
        const isSelf = p.id === myId;
        out.push({
          kind: 'unit',
          unit: p,
          id: p.id,
          label: `P${slotNum} ${hName}${isSelf ? ' (我)' : ''}`,
          sub: `HP ${p.hp ?? '?'}/${p.maxHp ?? '?'} · #${p.nodeId ?? 0}`,
          picked: pickedUnits.includes(p.id),
          tone: isSelf ? 'self' : 'player',
        });
      }
      for (const m of liveGame.monsters || []) {
        if (!legalUnitIds.has(m.id)) continue;
        out.push({
          kind: 'unit',
          unit: m,
          id: m.id,
          label: `${m.name || '怪物'}`,
          sub: `HP ${m.hp ?? '?'}/${m.maxHp ?? '?'} · #${m.nodeId ?? 0}`,
          picked: pickedUnits.includes(m.id),
          tone: 'monster',
        });
      }
    }
    if (wantsNode) {
      const nodeLabelMap = new Map<number, string>();
      for (const bn of board?.nodes || []) nodeLabelMap.set(bn.id, bn.label);
      const sortedNodes = Array.from(legalNodeIds).sort((a, b) => a - b);
      for (const nid of sortedNodes.slice(0, 14)) {
        const lbl = nodeLabelMap.get(nid) || '';
        out.push({
          kind: 'node',
          id: nid,
          label: `格 #${nid}`,
          sub: lbl && lbl !== '普通格' ? lbl : undefined,
          picked: pickedNodes.includes(nid),
          tone: 'node',
        });
      }
    }
    return out;
  }, [heldSkillId, shadows, shadowUid, activeAb, liveGame, legalUnitIds, legalNodeIds, pickedUnits, pickedNodes, manifest, myId, board]);

  const handlePickTargetCandidate = (cand: TargetCandidateChip, previewOnly = false) => {
    if (busy) return;
    if (cand.shadowUid) { chooseShadow(cand.shadowUid); return; }
    if (cand.kind === 'unit') {
      if (!previewOnly && quickCast && isSingleTargetAb && !remoteChallenge(heldSkillId)) {
        releaseSelected({ targets: [cand.id], targetNodes: [] });
        return;
      }
      setPick((prev) => ({
        ...prev,
        targets: prev.targets.includes(cand.id)
          ? prev.targets.filter((x) => x !== cand.id)
          : activeAb?.units?.max === 1 ? [cand.id] : [...prev.targets, cand.id],
      }));
    } else {
      if (quickCast && isSingleTargetAb) {
        releaseSelected({ targets: [], targetNodes: [cand.id] });
        return;
      }
      setPick((prev) => ({
        ...prev,
        targetNodes: prev.targetNodes.includes(cand.id)
          ? prev.targetNodes.filter((x) => x !== cand.id)
          : [...prev.targetNodes, cand.id],
      }));
    }
  };

  const held: HeldCast | null = (() => {
    if (heldCard && !battleView) {
      const ab = abilityOfCard(abilities, heldCard.cardId);
      const chk = liveGame ? abilityCheck(ab, liveGame, pve, myId, pick) : { ok: false, reason: '快照还没到' };
      return {
        kind: 'card',
        ref: Number(heldCard.uniqueId || 0),
        label: heldCard.name || cardNameOf(heldCard.cardId) || `卡 #${heldCard.cardId}`,
        summary: ab ? abilitySummary(ab, pve) : '没有条件表：直接按「打出」',
        canRelease: chk.ok,
        reason: chk.reason,
        targetNames: pickedUnits.map(unitNameOf),
        targetNodes: pickedNodes,
        maxUnits: ab?.units?.max ?? undefined,
        singleTarget: isSingleTargetAb,
      };
    }
    if (heldCard && battleView) {
      const cost = battleCostOfCard(heldCard);
      const afford = !pve || cost <= battlePointLeft;
      return {
        kind: 'card',
        ref: Number(heldCard.uniqueId || 0),
        label: heldCard.name || cardNameOf(heldCard.cardId) || `卡 #${heldCard.cardId}`,
        summary: pve ? `战斗牌 · 花费 ${cost} 点 · ${battlePointText}` : '战斗牌 · 一场一张',
        canRelease: canBattlePlay && afford,
        reason: !canBattlePlay
          ? (pve ? '本场战斗资源点数已用完' : '本场已出过牌')
          : `点数不够：这张牌要 ${cost} 点，只剩 ${battlePointLeft} 点`,
        targetNames: [],
        targetNodes: [],
        singleTarget: false,
      };
    }
    if (heldSkillRow) {
      const ab = abilityOfSkill(abilities, heldSkillRow.sid);
      const chk = liveGame ? abilityCheck(ab, liveGame, pve, myId, pick) : { ok: false, reason: '快照还没到' };
      return {
        kind: 'skill',
        ref: heldSkillRow.sid,
        maxUnits:ab?.units?.max??undefined,
        label: heldSkillRow.name,
        summary: remoteChallenge(heldSkillId) ? (heldSkillId===12001?'选择六格以外的对手':'选择一只怪物发动远程侵入')
          : heldSkillId === 11102 ? '选择一个影子传送，随后吸收全部影子'
          : skillCardRule ? `${heldSkillId === 11903 ? '可选攻击或防御牌' : '选择手牌'} · ${skillCards.length}/${skillCardRule.max ?? handCards.length}`
          : ab ? abilitySummary(ab, pve) : '确认发动技能',
        canRelease: chk.ok && heldSkillRow.usable && !skillCardError && (heldSkillId !== 11102 || !!selectedShadow),
        reason: heldSkillRow.why || skillCardError || (heldSkillId === 11102 && !selectedShadow ? "请先选择影子" : chk.reason),
        targetNames: pickedUnits.map(unitNameOf),
        targetNodes: pickedNodes,
        singleTarget: isSingleTargetAb,
      };
    }
    return null;
  })();

  // ------------------------------------------------------------ 棋盘高亮
  const nodeActionMap = useMemo(() => {
    const m = new Map<number, ActionOption>();
    if (isPreviewMode) return m;
    if (movePending) {
      const label = movePending.name === 'ChoiceDirectionC2S' ? '选方向' : '移动';
      for (const n of moveCands) m.set(n, { id: `@move:${n}`, desc: `${label} → #${n}` });
      return m;
    }
    if (heldSkillId === 11102) {
      for (const { node } of shadows) m.set(node, { id: `@shadow:${node}`, desc: `传送至影子 #${node}` });
      return m;
    }
    if (activeAb) {
      for (const n of highlightNodes) m.set(n, { id: `@aim:${n}`, desc: `目标地块 #${n}` });
    }
    return m;
  }, [isPreviewMode, movePending, moveCands, activeAb, highlightNodes, heldSkillId, shadows]);

  // ------------------------------------------------------------ 主圆钮 / 快捷动作 / 说明
  const castSub = (() => {
    if (battleView) {
      const n = battleCards.length;
      const pts = pve ? ` · ${battlePointText}` : '';
      if (heldCard) return `战斗牌 1 / 可出 ${n}${pts}`;
      return `${battleSide === 'attacker' ? '攻击牌' : '防御牌'} ${n} 张${pts}`;
    }
    if (heldCard) return `已选 1 / 手牌 ${handCards.length}`;
    if (heldSkillRow) return '发动技能 · 点圆钮释放';
    return `手牌 ${handCards.length}`;
  })();

  const main: MainAction = (() => {
    if (isPreviewMode) {
      return { label: rolling ? '移动中' : '试玩掷骰', sub: 'GO GO GO', note: '本地试玩', ready: !rolling && Boolean(board?.nodes.length), run: demoRoll };
    }
    if (heldCard) {
      return { label: '打出！', sub: battleView ? '战斗出牌' : '出牌', note: castSub, ready: held?.canRelease ?? true, run: releaseSelected };
    }
    if (heldSkillRow) {
      return { label: '释放！', sub: '发动技能', note: castSub, ready: !noSkill && Boolean(held?.canRelease), run: releaseSelected };
    }
    if (battleView) {
      return {
        label: '出牌完毕',
        sub: pve
          ? (canBattlePlay ? `${battlePointText} · 还能继续出` : '点数已用完')
          : (canBattlePlay ? '也可点牌出牌' : '本场已出过牌'),
        note: castSub,
        ready: true,
        run: finishBattleCards,
      };
    }
    if (has('AskBattleC2S')) {
      return { label: '应战', sub: '接受挑战', note: '发起战斗', ready: true, run: () => act({ action: 'askBattle', isBattle: true }) };
    }
    if (has('BattleChoiceC2S')) {
      return { label: '闪避', sub: '尝试躲避', note: '闪避攻击', ready: true, run: () => act({ action: 'battleChoice', dodge: true }) };
    }
    if (has('BattleThrowDiceC2S')) {
      return { label: '战斗掷骰', sub: 'GO GO GO', note: '战斗掷骰', ready: true, run: () => act({ action: 'battleDice' }) };
    }
    if (has('ThrowDiceC2S')) {
      return { label: '掷骰子', sub: 'GO GO GO', note: '掷骰决定步数', ready: true, run: () => act({ action: 'throwDice' }) };
    }
    if (has('UseEffectCardC2S')) {
      return { label: '移动!', sub: 'GO GO GO', note: '结束用牌 · ' + castSub, ready: true, run: () => act({ action: 'useEffectCard', cardId: 0 }) };
    }
    if (movePending && !moveCands.length) {
      return { label: '刷新方向', sub: '未获取到路径', note: '重新同步对局', ready: true, run: refresh };
    }
    if (has('ChoiceDirectionC2S')) {
      return { label: '点棋盘', sub: '选择方向', note: '点击箭头选择方向', ready: false, run: () => {} };
    }
    if (has('MoveC2S')) {
      return { label: '点棋盘', sub: '选择方向', note: '点击箭头选择移动方向', ready: false, run: () => {} };
    }
    if (has('PursuitC2S') || has('MonsterPursuitC2S')) {
      return {label:'突击',sub:'选择目标',note:'选择追击目标或离开',ready:false,run:()=>{}};
    }
    if (myActions.length) {
      return {
        label: '待处理',
        sub: '查看选项',
        note: '查看待处理事项',
        ready: true,
        run: () => setPanel('pending'),
      };
    }
    const cur = Number(liveGame?.curPlayerId || 0);
    if (!cur || cur === myId) {
      return { label: '等待', sub: '同步中', note: '等待服务器下发下一步操作', ready: false, run: () => {} };
    }
    return { label: '等待', sub: '对手行动中', note: `当前行动者 #${cur}`, ready: false, run: () => {} };
  })();

  const quick: QuickAction[] = (() => {
    if (isPreviewMode) return [];
    const out: QuickAction[] = [];
    // 战斗类先出：不应战 / 不闪避会把整局卡住
    if (has('AskBattleC2S')) {
      out.push({ key: 'ask', label: '应战', icon: '战', tone: 'danger', sub: 'AskBattleC2S{isBattle:true}', run: () => act({ action: 'askBattle', isBattle: true }) });
      out.push({ key: 'noask', label: '不战', icon: '避', tone: 'ghost', sub: '放弃本次战斗', run: () => act({ action: 'askBattle', isBattle: false }) });
    }
    if (has('BattleChoiceC2S')) {
      out.push({ key: 'dodge', label: '闪避', icon: '闪', tone: 'danger', sub: 'BattleChoiceC2S{dodge:true}', run: () => act({ action: 'battleChoice', dodge: true }) });
      out.push({ key: 'tank', label: '硬抗', icon: '抗', tone: 'ghost', sub: '承受攻击', run: () => act({ action: 'battleChoice', dodge: false }) });
    }
    if (has('BattleThrowDiceC2S')) out.push({ key: 'bdice', label: '战斗掷骰', icon: '战', tone: 'danger', run: () => act({ action: 'battleDice' }) });
    if (has('BombThrowDiceC2S')) out.push({ key: 'bomb', label: '炸弹骰', icon: '炸', tone: 'danger', run: () => act({ action: 'bombDice' }) });
    if (has('GambleThrowDicC2S')) out.push({ key: 'gamble', label: '赌博掷骰', icon: '赌', tone: 'gold', run: () => act({ action: 'gambleDice' }) });
    if (has('StopOrContinueC2S')) {
      out.push({ key: 'go', label: '继续前进', icon: '行', tone: 'main', run: () => act({ action: 'stopOrContinue', stop: false }) });
      out.push({ key: 'stop', label: '停下', icon: '停', tone: 'ghost', run: () => act({ action: 'stopOrContinue', stop: true }) });
    }
    if (has('ThrowDiceResultC2S')) {
      const p = Number(liveGame?.lastDice?.point || 0);
      out.push({ key: 'point', label: `上报点数 ${p}`, icon: '点', tone: 'main', run: () => act({ action: 'throwDiceResult', point: p }) });
    }
    if (has('MoveAgainC2S')) out.push({ key: 'again', label: '再走一次', icon: '行', tone: 'main', run: () => act({ action: 'moveAgain' }) });
    if (movePending && moveCands.length > 0) {
      const nodeLabelMap = new Map<number, string>();
      for (const bn of board?.nodes || []) nodeLabelMap.set(bn.id, bn.label);
      for (const nid of moveCands) {
        const lbl = nodeLabelMap.get(nid);
        out.push({
          key: `mv-${nid}`,
          label: `#${nid}${lbl && lbl !== '普通格' ? ` · ${lbl}` : ''}`,
          icon: '走',
          tone: 'main',
          sub: `前往 #${nid}`,
          run: () =>
            act({
              expectedSn: movePending.sn, action: movePending.name === 'ChoiceDirectionC2S' ? 'choiceDirection' : 'move',
              direction: nid,
            }),
        });
      }
    }
    if (has('UseEffectCardC2S') && !heldCard && !heldSkillRow && !battleView) {
      out.push({ key: 'skip', label: '结束用牌', icon: '牌', tone: 'ghost', sub: 'UseEffectCardC2S{cardId:0}', run: () => act({ action: 'useEffectCard', cardId: 0 }) });
    }
    if (has('TriggerEventC2S')) out.push({ key: 'evt', label: '触发事件', icon: '事', tone: 'info', run: () => act({ action: 'triggerEvent' }) });
    if (has('TriggerDestinyC2S')) out.push({ key: 'dest', label: '触发命运', icon: '命', tone: 'info', run: () => act({ action: 'triggerDestiny' }) });
    const story = myActions.find(a => a.name === 'NotifyStoryC2S');
    if (story) out.push({ key: 'story', label: '跳过剧情', icon: '剧', tone: 'info', run: () => act({ action: 'pveStory', index: 0, expectedSn: story.sn }) });
    return out;
  })();

  const note = movePending && !moveCands.length
    ? '尚未获取移动方向，请刷新后再试'
    : allowBack ? '方向卡生效，本次移动可选择来路' : '';

  // ------------------------------------------------------------ 快捷指令（本地解析，不走 AI ws）
  const [cmdInput, setCmdInput] = useState('');
  function runCmd(e: React.FormEvent) {
    e.preventDefault();
    const cmd = cmdInput.trim();
    if (!cmd) return;
    setCmdInput('');
    if (cmd === 'roll' || cmd === 'dice') { act({ action: 'throwDice' }); return; }
    if (cmd === 'skip') { act({ action: 'useEffectCard', cardId: 0 }); return; }
    if (cmd === 'end') { act({ action: 'battleCard', expectedSn: battleWin?.sn, cardUid: 0 }); return; }
    if (cmd === 'room') { act({ action: 'syncRoom' }); return; }
    if (cmd === 'refresh') { refresh(); return; }
    const mv = /^(?:mv|move):(\d+)$/i.exec(cmd);
    if (mv) { act({ action: 'move', direction: Number(mv[1]) }); return; }
    const dir = /^(?:dir|cd):(\d+)$/i.exec(cmd);
    if (dir) { act({ action: 'choiceDirection', direction: Number(dir[1]) }); return; }
    try {
      const body = JSON.parse(cmd) as Record<string, unknown>;
      act(body);
    } catch {
      toast('看不懂这条指令：支持 roll / mv:15 / dir:8 / skip / end / room / refresh，或直接粘 /api/act 的 JSON');
    }
  }

  // ------------------------------------------------------------ 展示数据
  const [eventFilter, setEventFilter] = useState<string>('all');
  // BattleProperty.level is Hero.Lv. Keep the preview star field as a fallback.
  const displayPlayers = useMemo(() => (isPreviewMode ? demoPlayers : liveGame?.players ?? [])
    .map(p => p.lv == null ? p : {...p,star:p.lv}), [isPreviewMode,demoPlayers,liveGame?.players]);
  const displayMonsters = isPreviewMode ? [] : liveGame?.monsters || [];
  const displayLogs = isPreviewMode ? demoLogs : logs;

  const filteredLogs = useMemo(() => {
    const list = [...displayLogs].reverse();
    if (eventFilter === 'all') return list;
    return list.filter((item) => {
      const text = `${item.t || ''} ${item.msg || item.text || ''}`;
      if (eventFilter === 'move') return /掷骰|移动|传送|步|dice|move/i.test(text);
      if (eventFilter === 'battle') return /战斗|伤害|攻击|防御|血量|击倒|battle|hp/i.test(text);
      if (eventFilter === 'card') return /牌|商店|遗物|筹码|购买|card|shop/i.test(text);
      return /错误|异常|警告|init|系统/i.test(text);
    });
  }, [displayLogs, eventFilter]);

  const roundNum = isPreviewMode ? Math.floor(demoStep / 4) + 1 : liveGame?.round || 0;
  const stageBadge = isPreviewMode
    ? '官方地格预览'
    : live.snapshot?.phase || `state=${liveGame?.state ?? 0}`;
  const mapSummary = isPreviewMode
    ? `${board?.mapTitle || '异变图书馆'} · 演示模式`
    : `${liveGame?.mapName || '等待进入对局'}${liveGame?.modeName ? ` · ${liveGame.modeName}` : ''}`;

  // 这些阶段由手牌和棋盘直接处理，其余选择弹出待处理面板。
  const DOCK_HANDLED_PROTOS = new Set([
    'UseEffectCardC2S',
    'ThrowDiceC2S',
    'MoveC2S',
    'ChoiceDirectionC2S',
    'BattleUseCardC2S',
    'BattleThrowDiceC2S',
    'AskBattleC2S',
    'BattleChoiceC2S',
    'RelicContendC2S', 'RelicContendPkEndC2S', 'VoteC2S',
  ]);
  const pursuit=myActions.find(a=>a.sn && (a.name==='MonsterPursuitC2S'||a.name==='PursuitC2S'));
  const modalActions = myActions.filter((a) => a!==pursuit && !DOCK_HANDLED_PROTOS.has(String(a.name || '')));
  const aimingBoard = Boolean(!isPreviewMode && (movePending || (activeAb && activeAb.use === 'normal' && nodeActionMap.size > 0)));
  const selectedNodeSet = useMemo(() => new Set(selectedShadow ? [selectedShadow.node] : pickedNodes), [pickedNodes, selectedShadow]);
  const selectedUnitSet = useMemo(() => new Set(pickedUnits), [pickedUnits]);

  useGameAudio(isPreviewMode ? null : liveGame, board?.sceneKey, isPreviewMode);
  const arena = inMatch || isPreviewMode;
  const [trial, setTrial] = useState('');
  const [trialRound, setTrialRound] = useState(0);
  const [demoFight,setDemoFight] = useState(() => params.get('battle') === '1' && params.get('mode') === 'preview');
  // A broadcast challenge is visible to defenders too. Only the requester may answer it.
  const observedChallenge = !myActions.length && (!liveGame?.battle?.attacker || liveGame.battle.isEnd)
    ? liveGame?.pending?.find(a=>a.name==='AskBattleC2S' && a.playerId && a.playerId!==myId && !a.isMine)
    : undefined;
  const fightActions = observedChallenge ? [observedChallenge] : myActions;
  const liveFight = useFightPresentation(liveGame?.battle, fightActions, liveGame?.roomId, displayPlayers, displayMonsters);
  const fighting = isPreviewMode ? demoFight : inMatch && liveFight.visible;
  const pendingKey = inMatch && !liveFight.replay ? modalActions.map(a => `${a.name}-${a.sn}`).join(',') : '';
  useEffect(() => {
    setPanel(pendingKey ? 'pending' : null);
  }, [pendingKey, arena, isPreviewMode, sessionKey]);

  const demoCards: DockCard[] = (demoPlayers[0].hand || []).map(c => ({
    uid: c.id ?? 0, cardId: c.cardId ?? 0, name: c.name || '手牌',
    cardType: cardTypeOf(c.cardId), cost: manifest?.cardNames[String(c.cardId)]?.cost || 0,
    description: cleanDesc(cardTable?.[String(c.cardId)]?.description || abilityOfCard(abilities, c.cardId)?.desc), temp: false,
    reason: '试玩仅展示手牌，可点击右下角掷骰', playable: false, needsTarget: false,
  }));

  // 键盘快捷键：Esc 放下当前举起卡牌/技能；Space 触发主行动
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((fighting && !battleView) || !arena || e.repeat || document.querySelector('.xs-modal-backdrop, .xs-shell-ai')) return;
      if (panel) {
        if (panel === 'menu' && e.key === 'Escape') setPanel(null);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName?.toUpperCase() || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape' && (heldCardUid || heldSkillId)) {
        e.preventDefault();
        clearSelection();
      } else if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'A' && main.ready && !busy) {
        e.preventDefault();
        main.run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [heldCardUid, heldSkillId, clearSelection, main, busy, arena, panel, fighting, battleView]);

  const boardProps = {
    board, players: displayPlayers, monsters: displayMonsters, manifest, isPreviewMode,
    curPlayerId: isPreviewMode ? demoPlayers[demoStep % demoPlayers.length]?.id : liveGame?.curPlayerId,
    myPlayerId: isPreviewMode ? demoPlayers[0].id : myId,
    lastMove: isPreviewMode ? demoLastMove : liveGame?.lastMove,
    actionableByNode: nodeActionMap, aiming: aimingBoard,
    selectedNodeIds: isPreviewMode ? undefined : selectedNodeSet,
    selectedUnitIds: isPreviewMode ? undefined : selectedUnitSet,
  };

  const mapView = (
    <BoardCanvas
      {...boardProps}
      sceneOptions={sceneOptions}
      selectedPreviewScene={previewScene}
      onSelectPreviewScene={setPreviewScene}
      onNodeClick={id => {
        onNodeClick(id);
        if (nodeActionMap.has(id)) setPanel(null);
      }}
      onTriggerNodeAction={(opt) => {
        const m = /^@(?:move|aim):(\d+)$/.exec(opt.id);
        if (m) {
          onNodeClick(Number(m[1]));
          setPanel(null);
        }
      }}
    />
  );

  const controls = (
    <section className="xs-card xs-status-compact">
      <div className="xs-card-header" style={{ marginBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span className={`xs-badge ${hasLiveBoard ? 'ok' : ''}`}>{stageBadge}</span>
          <strong style={{ fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {mapSummary}
          </strong>
        </div>
        <span className="xs-badge neutral">第 {roundNum} 轮</span>
      </div>

      {notice ? <div className="xs-badge warn" style={{ marginBottom: 8 }}>{notice}</div> : null}
      {!notice && lastError ? <div className="xs-badge warn" style={{ marginBottom: 8 }}>{lastError}</div> : null}

      {arena && authToken() && <p className="xs-subtext">
        {live.snapshot?.connected ? '账号在线' : '未登录游戏'} · {sseState === 'open' ? '实时同步中' : '等待实时连接'}
      </p>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {authToken() && (
          <button type="button" className="xs-btn xs-btn-sm" onClick={refresh}>
            <RefreshCw size={12} />刷新
          </button>
        )}
        {isPreviewMode && (hasLiveBoard || inLiveRoom) ? (
          <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" onClick={() => setForcePreview(false)}>
            <Play size={12} />
            切回真实对局
          </button>
        ) : null}
        {!isPreviewMode && (inMatch || hasLiveBoard) ? (
          <button type="button" className="xs-btn xs-btn-sm" onClick={() => setForcePreview(true)}>
            图鉴预览
          </button>
        ) : null}
        {!inLiveRoom ? (
          <a className="xs-btn xs-btn-sm xs-btn-primary" href={playHref(sessionKey)}>
            前往房间大厅
          </a>
        ) : null}
        {!isPreviewMode && (hasLiveBoard || inLiveRoom) ? (
          <button
            type="button"
            className={`xs-btn xs-btn-sm ${debugOpen ? 'xs-btn-primary' : ''}`}
            style={{ marginLeft: 'auto' }}
            onClick={() => setDebugOpen((v) => !v)}
            title="展开快捷指令与原始协议调试面板"
          >
            <Terminal size={12} />
            {debugOpen ? '收起调试' : '指令/协议'}
          </button>
        ) : null}
      </div>

      {debugOpen && !isPreviewMode && (hasLiveBoard || inLiveRoom) ? (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--at-border)' }}>
          <form onSubmit={runCmd} style={{ display: 'flex', gap: 6 }}>
            <input
              className="xs-input"
              placeholder="指令：roll / mv:15 / dir:8 / skip / end / room 或 JSON"
              value={cmdInput}
              onChange={(e) => setCmdInput(e.target.value)}
            />
            <button type="submit" className="xs-btn xs-btn-sm xs-btn-primary">
              <Send size={12} />
              发
            </button>
          </form>
        </div>
      ) : null}
    </section>
  );

  const pendingView = (
    <div id="xs-pending">
      <PendingPanel
        actions={debugOpen || !modalActions.length ? myActions : modalActions}
        showProtocol={!arena || debugOpen}
        game={liveGame}
        me={mePlayer}
        cardTable={cardTable}
        chips={chips}
        busy={busy}
        onAct={act}
        onSendRaw={sendRaw}
        onToast={toast}
      />
    </div>
  );

  const selected = displayPlayers.find(p => p.id === detailId) ?? displayPlayers[0];
  const infoPve = isPreviewMode ? params.get('pve') === '1' : pve;
  const selectedSkills = skillSetOf(heroes, !isPreviewMode && selected?.id === myId ? liveGame : null,
    selected?.heroId, infoPve, selected);
  const playersView = selected && (
    <PlayerInfo player={selected} players={displayPlayers} myId={boardProps.myPlayerId}
      onSelect={setDetailId} pve={infoPve} preview={isPreviewMode}
      skills={selectedSkills.skills.map(s => ({...s, description: cleanDesc(abilityOfSkill(abilities, Number(s.id))?.desc)}))}
      activeId={selectedSkills.activeSkillId} monsterCount={displayMonsters.length}
      cardName={cardNameOf}
      target={isPreviewMode ? undefined : targetCandidates.find(t => t.kind === 'unit' && t.id === selected.id)}
      onTarget={target => { handlePickTargetCandidate(target); setPanel(null); }} />
  );

  const logView = (
    <section className="xs-card">
      <div className="xs-card-header">
        <div className="xs-card-title">
          <Activity size={16} />
          <span>关键事件轴</span>
        </div>
        <select
          className="xs-input"
          style={{ width: 'auto', padding: '4px 10px', fontSize: 12 }}
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          aria-label="筛选事件类型"
        >
          <option value="all">全部事件 ({displayLogs.length})</option>
          <option value="move">移动 / 掷骰</option>
          <option value="battle">战斗 / 伤害</option>
          <option value="card">卡牌 / 商店</option>
          <option value="sys">系统 / 异常</option>
        </select>
      </div>

      <div className="xs-timeline">
        {filteredLogs.length === 0 ? (
          <div className="xs-subtext" style={{ padding: '10px 4px', textAlign: 'center' }}>
            暂无匹配的事件记录
          </div>
        ) : (
          filteredLogs.map((ev, i) => (
            <div key={`${ev.seq ?? i}-${i}`} className="xs-event-row">
              {ev.t ? (
                <span className="xs-badge neutral" style={{ padding: '1px 6px', fontSize: 10.5 }}>
                  {ev.t}
                </span>
              ) : null}
              <span style={{ flex: 1, lineHeight: 1.45 }}>{ev.msg || ev.text || JSON.stringify(ev)}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );

  const trialView = isPreviewMode && trial ? (
    <MarketPanel key={trial + trialRound} name={trial} me={demoPlayers[0]} others={demoPlayers.slice(1)}
      data={{ relics: trialRound % 2 ? [50006, 50027, 50001] : [50001, 50008, 50011],
        cards: demoCards.slice(0, 5).map(c => c.cardId), gold: 4, alreadys: [false,false,true],
        talentSkillFreeCard: [true] }}
      chips={chips} cardTable={Object.fromEntries(demoCards.map(c => [c.cardId, c]))} busy={false}
      onAct={body => {
        if (body.action === 'pveChipReroll') { setTrialRound(v => v + 1); return; }
        setPanel(null);
        toast('试玩完成，未消耗星币或筹码');
      }} />
  ) : null;
  const panelContent = panel === 'map' ? (
    <>
      {mapView}
      <p className="xs-subtext">拖动场景浏览地格，点击定位按钮回到行动角色。粉色圈表示可移动或可选择的目标。</p>
    </>
  ) : panel === 'players' ? playersView : panel === 'logs' ? logView :
    panel === 'pending' ? (trialView ?? pendingView) : (
      <>
        {isPreviewMode && <div className="mk-trial">
          <button type="button" className="xs-btn" onClick={() => { setPanel(null); setDemoFight(true); }}>战斗试玩</button>
          {Object.entries({SelectRelicC2S:'筹码选择',ShopBuyC2S:'卡牌商店',PVEShopBuyC2S:'合作商店'}).map(([key,label]) =>
            <button key={key} type="button" className="xs-btn" onClick={() => { setTrial(key); setPanel('pending'); }}>{label}</button>)}
        </div>}
        {controls}
        {debugOpen && !isPreviewMode && myActions.length > 0 && pendingView}
      </>
    );

  const waiting = !forcePreview && !!live.game?.roomId && [0,1].includes(Number(live.game.state));
  if (waiting && live.game) return <RoomWait key={live.game.roomId} options={roomOptions} game={live.game} busy={busy} act={liveAct}
    error={lastError || live.game.lastError?.msg || ''}
    back={()=>window.location.assign(gateHref(sessionKey))}/>;
  const pickPreview = forcePreview && params.get('panel') === 'heroes';
  if (pickPreview || (!isPreviewMode && [10,15,20].includes(liveGame?.state ?? -1))) {
    return <ReducedMotion.Provider value={motion.reduced}><HeroPick key={pickPreview ? 'preview' : liveGame?.roomId}
      onPrivateSkin={(hero,item) => {
        const g = live.game;
        if (!pickPreview && g) setPrivateSkin(item ? {room:g.roomId,player:g.myPlayerId,hero,item} : undefined);
      }}
      game={pickPreview ? null : live.game} heroes={heroes} pve={pickPreview ? params.get('pve') !== '0' : pve}
      busy={!pickPreview && busy} act={liveAct} connectionError={pickPreview ? '' : lastError} /></ReducedMotion.Provider>;
  }

  return (
    <TopNavShell
      activeTab={isPreviewMode && !hasLiveBoard ? 'preview' : 'play'}
      sessionKey={sessionKey}
      onSessionChange={setSessionKey}
      wsState={sseState}
      linkKind="sse"
      connectedNick={live.snapshot?.nick}
      connectedOnline={live.snapshot?.connected}
    >
      {inMatch && liveGame && <PveVote key={liveGame.roomId} game={liveGame} busy={busy} onAct={act} />}
      {inMatch && liveGame && <RelicContestPanel key={sessionKey + '-' + liveGame.roomId}
        game={liveGame} busy={busy} onAct={act} />}
      {arena ? (
        <ReducedMotion.Provider value={motion.reduced}>
        <MatchArena motion={motion} pve={pve} moveSn={walking && !battleView && rejectionCode!==11023?movePending?.sn:undefined} moveBlocked={busy || !!battleView}
          key={isPreviewMode ? 'preview' : liveGame?.roomId}
          {...boardProps}
          round={roundNum}
          movement={isPreviewMode ? undefined : liveGame ?? undefined}
          dice={isPreviewMode ? demoDice : liveGame?.lastDice}
          message={notice || (!isPreviewMode ? lastError : '')}
          onNodeClick={onNodeClick}
          targets={isPreviewMode ? [] : targetCandidates}
          onTarget={handlePickTargetCandidate}
          panel={panel}
          onPlayer={id => { setDetailId(id); setPanel('players'); }}
          onPanel={setPanel}
          panelContent={panelContent}
          hasPending={Boolean(pendingKey)}
          pursuit={inMatch && !fighting && pursuit?.sn ? {sn:pursuit.sn,monsters:pursuit.name==='MonsterPursuitC2S',busy,
            submit:id=>act(pursuit.name==='MonsterPursuitC2S'
              ?{action:'monsterPursuit',selectId:id,expectedSn:pursuit.sn}
              :{action:'pursuit',selectPlayerId:id,expectedSn:pursuit.sn})}:undefined}
          targetFocus={remoteChallenge(heldSkillId)?targetCandidates.find(c=>c.picked)?.unit?.nodeId:undefined}
        >
          {fighting && <FightStage
            key={isPreviewMode ? 'demo' : String(liveFight.battle?.battleId ?? 'ask')}
            mode={liveGame?.mode} speedType={liveGame?.speedType} pve={pve}
            players={liveFight.replay?.players??displayPlayers} monsters={liveFight.replay?.monsters??displayMonsters}
            myId={isPreviewMode ? demoPlayers[0].id : myId}
            startingHp={liveFight.replay?.hp}
            onPlaybackEnd={liveFight.replay?liveFight.complete:undefined}
            canSkip={fightActions.length>0}
            pending={isPreviewMode || liveFight.replay ? [] : fightActions} battle={isPreviewMode ? null : liveFight.battle}
            demo={isPreviewMode} close={() => setDemoFight(false)} busy={!isPreviewMode && busy} act={act} />}
          <CardDock
            preview={isPreviewMode}
            cards={isPreviewMode ? demoCards : dockCards}
            skills={fighting ? [] : dockSkills}
            cardUses={isPreviewMode ? 0 : mePlayer?.useCardNum}
            cardMax={isPreviewMode ? 1 : mePlayer?.useCardMaxNum}
            held={isPreviewMode ? null : held}
            targetCandidates={isPreviewMode ? [] : targetCandidates}
            quickCast={quickCast}
            onToggleQuickCast={toggleQuickCast}
            onPickTargetCandidate={handlePickTargetCandidate}
            mainAction={main}
            quickActions={quick.filter(q => q.label !== main.label)}
            phaseNote={note}
            castOpen={!isPreviewMode && castOpen}
            noSkill={noSkill}
            battle={!isPreviewMode && battleView}
            battleHint={battleHintText}
            battlePointLeft={pve ? battlePointLeft : null}
            battlePointLimit={pve ? battlePointLimit : null}
            handLimit={isPreviewMode ? 0 : handLimit}
            busy={busy}
            onPickCard={pickCard}
            onPickSkill={pickSkill}
            onRelease={() => releaseSelected()}
            onCancelHeld={clearSelection}
            onClearTargets={clearTargets}
          />
        </MatchArena>
        </ReducedMotion.Provider>
      ) : (
        <div className="xs-play-grid">
          {mapView}
          <div className="xs-stack">
            {controls}
            <RoomPhasePanel
              game={liveGame}
              sessionKey={sessionKey}
              busy={busy}
              onAct={act}
            />
            {(modalActions.length > 0 || (debugOpen && myActions.length > 0)) && pendingView}
            {playersView}
            {logView}
          </div>
        </div>
      )}
    </TopNavShell>
  );
};
