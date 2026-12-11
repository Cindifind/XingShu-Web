import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Crosshair, Play, RefreshCw, Send, Swords, Terminal, Users } from 'lucide-react';
import { BoardCanvas, heroTitle } from '../components/BoardCanvas';
import { TopNavShell } from '../components/TopNavShell';
import {
  CardDock,
  type DockCard,
  type DockSkill,
  type HeldCast,
  type TargetCandidateChip,
} from '../components/CardDock';
import type { MainAction, QuickAction } from '../components/TurnActions';
import { PendingPanel } from '../components/PendingPanel';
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
  type GamePlayerSnapshot,
  type HandCardSnapshot,
  type HeroCatalogEntry,
  type RoomModeSpec,
} from '../shared/api';
import { gateHref } from '../shared/links';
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
  unitCandidates,
  unitPickError,
  type AbilitySelection,
  type TargetUnit,
} from '../shared/abilities';
import {
  heroAvatarUrl,
  loadAssetManifest,
  loadBoardsCatalog,
  playerColor,
  resolveBoardFromLiveOrPreview,
  sceneDisplayName,
  type AssetManifest,
  type BoardsCatalog,
} from '../shared/boardEngine';

/**
 * 对局页（纯 React / SSE）。
 *
 * <p>数据链路和旧 Vue 版一致，**不再**走 AI 专用的 /api/web/ws：
 *  · 推送：GET /api/sse（只告诉「变了」）→ 去抖后拉 GET /api/game 拿完整快照；
 *  · 动作：POST /api/act（高层动作，网关按 pending 自动补 info.sn）；
 *  · 兜底：POST /api/send（原始协议，values 必须自带 info.sn）。
 *
 * <p>交互对齐官方客户端：点手牌只是「举起」，去棋盘点单位 / 地块选目标，
 * 最后按主圆钮「打出 / 释放」才真正发 UseEffectCardC2S。移动窗口里点粉色圈
 * 的格子直接发 MoveC2S / ChoiceDirectionC2S。
 */

const DEMO_PLAYERS: GamePlayerSnapshot[] = [
  {
    id: 1001,
    slot: 0,
    heroId: 101,
    heroName: '帕露南',
    nodeId: 0,
    hp: 10,
    maxHp: 10,
    star: 0,
    gold: 12,
    attack: 1,
    defense: 2,
    hand: [
      { id: 1, name: '狂暴' },
      { id: 2, name: '加急加快' },
      { id: 3, name: '防御(中)' },
      { id: 4, name: '攻击(中)' },
    ],
  },
  {
    id: 1002,
    slot: 1,
    heroId: 102,
    heroName: '芬妮',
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
    slot: 2,
    heroId: 307,
    heroName: '二阶堂希罗',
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
    heroId: 308,
    heroName: '樱羽艾玛',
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
  const [sessionKey, setSessionKey] = useState<string>(() => params.get('key') || '');
  const [forcePreview, setForcePreview] = useState<boolean>(() => params.get('mode') === 'preview');
  const [previewScene, setPreviewScene] = useState<string>(() => params.get('scene') || 'Map_024');

  // ------------------------------------------------------------ 对局链路（SSE + POST）
  const live = useGameLive(sessionKey);
  const liveGame = live.game;
  const logs = live.logs;
  const sseState = live.sseState;
  const busy = live.busy;
  const lastError = live.lastError;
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
  const [heroNames, setHeroNames] = useState<Record<string, string> | null>(null);
  const [skillTable, setSkillTable] = useState<Record<string, { name?: string; cooldown?: number; heroId?: number }> | null>(null);
  const [modes, setModes] = useState<RoomModeSpec[] | null>(null);

  useEffect(() => {
    loadBoardsCatalog().then(setCatalog);
    loadAssetManifest().then(setManifest);
    api.getCards().then((res) => { if (res?.ok) setCardTable(res.cards); }).catch(() => {});
    api.getChips().then((res) => { if (res?.ok) setChips(res.chips); }).catch(() => {});
    api.getAbilities().then((res) => setAbilities(res)).catch(() => {});
    api.getHeroes().then((res) => {
      if (!res?.ok) return;
      setHeroes(res.heroes || []);
      setHeroNames(res.names || {});
      setSkillTable(res.skillTable || {});
    }).catch(() => {});
    api.getRoomOptions().then((res) => { if (res?.ok) setModes(res.modes || []); }).catch(() => {});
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

  const act = useCallback((body: Record<string, unknown>) => {
    void liveAct(body).then((err) => { if (err) toast(err); });
  }, [liveAct, toast]);
  const sendRaw = useCallback((proto: string, values: Record<string, unknown>) => {
    void liveSendRaw(proto, values).then((err) => { if (err) toast(err); });
  }, [liveSendRaw, toast]);

  // ------------------------------------------------------------ 预览 / 演示
  const hasLiveBoard = Boolean(
    liveGame && ((liveGame.lands?.length || 0) > 0 || Object.keys(liveGame.mapNodes || {}).length > 0),
  );
  const inLiveRoom = Boolean(liveGame && liveGame.roomId > 0);
  const isPreviewMode = forcePreview || (!hasLiveBoard && !inLiveRoom);
  const inMatch = !isPreviewMode && Number(liveGame?.state || 0) === 25;

  const [demoStep, setDemoStep] = useState(0);
  const [demoLastMove, setDemoLastMove] = useState<{ playerId: number; from: number; to: number } | null>(null);
  const [demoPlayers, setDemoPlayers] = useState<GamePlayerSnapshot[]>(DEMO_PLAYERS);
  const [demoLogs, setDemoLogs] = useState<GameLogEntry[]>([
    { seq: 1, t: 'init', msg: '游戏开始 · 森秋幻境（官方地格拓扑演示）' },
  ]);

  const board = useMemo(
    () => resolveBoardFromLiveOrPreview(catalog, isPreviewMode ? null : liveGame, previewScene),
    [catalog, isPreviewMode, liveGame, previewScene],
  );

  // 切换预览地图时把演示棋子挪到该图的合法出生点
  useEffect(() => {
    if (!isPreviewMode || !board || board.nodes.length === 0) return;
    const nodeIds = board.nodes.map((n) => n.id);
    const spawns = board.nodes.filter((n) => n.type === 1).map((n) => n.id);
    setDemoPlayers(
      DEMO_PLAYERS.map((p, idx) => ({
        ...p,
        nodeId: spawns[idx] ?? nodeIds[Math.min(idx * 8, nodeIds.length - 1)] ?? 0,
      })),
    );
    setDemoLastMove(null);
    setDemoStep(0);
    setDemoLogs([{ seq: 1, t: 'init', msg: `已加载官方地图：${board.mapTitle}（${board.nodes.length} 格）` }]);
  }, [isPreviewMode, board?.sceneKey]);

  const sceneOptions = useMemo(() => {
    if (!catalog) return [];
    return Object.keys(catalog.scenes)
      .sort()
      .map((key) => ({ key, label: sceneDisplayName(catalog, key) }));
  }, [catalog]);

  function demoRoll() {
    if (!board || board.nodes.length === 0) return;
    const actorIdx = demoStep % demoPlayers.length;
    const actor = demoPlayers[actorIdx];
    const roll = Math.floor(Math.random() * 6) + 1;
    const fromId = actor.nodeId ?? board.nodes[0].id;
    const curIndex = Math.max(0, board.nodes.findIndex((n) => n.id === fromId));
    const nextNode = board.nodes[(curIndex + roll) % board.nodes.length];
    setDemoPlayers((prev) => prev.map((p, i) => (i === actorIdx ? { ...p, nodeId: nextNode.id } : p)));
    setDemoLastMove({ playerId: actor.id, from: fromId, to: nextNode.id });
    setDemoStep((s) => s + 1);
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
  const has = useCallback((name: string) => myActions.some((a) => a.name === name), [myActions]);

  const handCards = useMemo(() => mePlayer?.cards || [], [mePlayer]);
  const handLimit = Number(liveGame?.cardInHandLimit || 0);

  const cardNameOf = (cardId?: number): string => {
    if (!cardTable || !cardId) return '';
    return cardTable[String(cardId)]?.name || '';
  };
  const cardTypeOf = (cardId?: number): number => {
    if (!cardTable || !cardId) return 0;
    return Number(cardTable[String(cardId)]?.cardType || 0) || 0;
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
  }, [battleType, handCards, cardTable]);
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
  const [moveArmed, setMoveArmed] = useState(-1);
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

  const clearTargets = useCallback(() => setPick({ targets: [], targetNodes: [] }), []);
  const clearSelection = useCallback(() => {
    setHeldCardUid(0);
    setHeldSkillId(0);
    setPick({ targets: [], targetNodes: [] });
  }, []);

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

  // 技能球：PVE / PVP 两套 id（拿错会被服务端回 11065）
  const dockSkills: DockSkill[] = (() => {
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
        let why = '对已选目标释放（单位 targetIds + 地块 targetNodeIds）';
        if (!max) why = '被动技能，不能主动释放';
        else if (!castOpen) why = '现在不是技能窗口：等服务端下发 UseEffectCardC2S';
        else if (noSkill) why = `服务端 notUseSkill=true：本回合禁放技能${left > 0 ? `（本地记录还剩 ${left} 回合）` : ''}`;
        else if (abWhy) why = abWhy;
        else if (left > 0) why = `服务端说可以放（本地 CD 记录 ${left} 可能滞后）`;
        return {
          sid,
          name: skillNameOf(sid) || `技能 #${sid}`,
          description: cleanDesc(ab?.desc),
          max,
          left,
          active: activeId === sid,
          usable: castOpen && !noSkill && max > 0 && !abWhy,
          why,
        };
      });
  })();
  const heldSkillRow = dockSkills.find((s) => s.sid === heldSkillId) || null;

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
  const moveData = (movePending?.data || {}) as { direction?: number | null };
  const srvDirection = moveData.direction == null ? null : Number(moveData.direction);
  const moveCands = useMemo(
    () => (movePending && liveGame ? moveCandidates(liveGame, mePlayer, srvDirection, directionBreak) : []),
    [movePending, liveGame, mePlayer, srvDirection, directionBreak],
  );
  const hasMoveWindow = Boolean(movePending);
  useEffect(() => {
    if (!hasMoveWindow) {
      setDirectionBreak(false);
      setMoveArmed(-1);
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
        // 这一格上站着活单位时，第一下只选中单位，再点一次才移动（否则点怪物就瞬移）
        if (units.length && moveArmed !== node) {
          setMoveArmed(node);
          toggleNodeTargets(node, units.map((u) => u.id));
          toast('已选中这一格上的单位；要移动过去请再点一次这一格');
          return;
        }
        act({
          action: movePending.name === 'ChoiceDirectionC2S' ? 'choiceDirection' : 'move',
          direction: node,
        });
        return;
      }
      if (units.length) {
        toggleNodeTargets(node, units.map((u) => u.id));
        return;
      }
      toast('这一步先选方向：点棋盘上粉色虚线圈的格子');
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
      if (quickCast && isSingleUnit) {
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
    act({ action: 'battleCard', cardUid: Number(c.uniqueId || 0) });
    clearSelection();
  }

  function finishBattleCards() {
    if (!battleView) { toast('现在不是战斗出牌窗口'); return; }
    act({ action: 'battleCard', cardUid: 0 });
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
    if (heldSkillRow) {
      const ab = abilityOfSkill(abilities, heldSkillRow.sid);
      const chk = abilityCheck(ab, liveGame, pve, myId, usePick);
      if (!chk.ok) { toast(chk.reason); return; }
      const t = resolveTargets(ab, liveGame, pve, myId, usePick);
      act({
        action: 'useEffectCard',
        skillId: heldSkillRow.sid,
        useSkill: true,
        targetIds: t.targetIds,
        targetNodeIds: t.targetNodeIds,
        targetBuildingGuids: t.targetBuildingGuids,
      });
      clearSelection();
    }
  }

  /** 点手牌：没选 → 举起；已选同一张 → 直接打出；已选别的 → 换这张 */
  function pickCard(uid: number) {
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

  /** 点技能球：没选 → 举起；已选同一个 → 直接释放 */
  function pickSkill(sid: number) {
    const s = dockSkills.find((x) => x.sid === sid);
    if (!s) return;
    if (!s.max) { toast(`${s.name} 是被动技能，不能主动释放`); return; }
    if (!castOpen || noSkill || !s.usable) { toast(s.why); return; }
    if (heldSkillId === sid) { releaseSelected(); return; }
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
        const reason = !castOpen ? '现在不是用牌窗口：等服务端下发 UseEffectCardC2S' : why;
        return {
          uid,
          cardId: Number(c.cardId || 0),
          name: c.name || cardNameOf(c.cardId) || `卡 #${c.cardId ?? uid}`,
          cost: Number(c.cost || 0),
          description: cleanDesc(c.description) || cleanDesc(cardTable?.[String(c.cardId || '')]?.description),
          cardType: cardTypeOf(c.cardId),
          temp: Boolean(c.temp),
          playable: castOpen && !why,
          reason,
          needsTarget: Boolean(ab && ((ab.units && ab.units.max !== 0) || ab.nodes)),
        };
      });

  const isSingleTargetAb = Boolean(
    activeAb &&
      activeAb.use === 'normal' &&
      ((activeAb.units && activeAb.units.min === 1 && activeAb.units.max === 1 && !activeAb.nodes) ||
        (activeAb.nodes && activeAb.nodes.min === 1 && activeAb.nodes.max === 1 && (!activeAb.units || activeAb.units.max === 0))),
  );

  // 快捷目标候选胶囊（与棋盘点击、右侧角色卡片 1:1 同步）
  const targetCandidates: TargetCandidateChip[] = useMemo(() => {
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
  }, [activeAb, liveGame, legalUnitIds, legalNodeIds, pickedUnits, pickedNodes, manifest, myId, board]);

  const handlePickTargetCandidate = (cand: TargetCandidateChip) => {
    if (busy) return;
    if (cand.kind === 'unit') {
      if (quickCast && isSingleTargetAb) {
        releaseSelected({ targets: [cand.id], targetNodes: [] });
        return;
      }
      setPick((prev) => ({
        ...prev,
        targets: prev.targets.includes(cand.id)
          ? prev.targets.filter((x) => x !== cand.id)
          : [...prev.targets, cand.id],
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
        label: heldSkillRow.name,
        summary: ab ? abilitySummary(ab, pve) : '没有条件表：直接按「释放」',
        canRelease: chk.ok && !noSkill,
        reason: noSkill ? '本回合禁放技能' : chk.reason,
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
    if (activeAb) {
      for (const n of highlightNodes) m.set(n, { id: `@aim:${n}`, desc: `目标地块 #${n}` });
    }
    return m;
  }, [isPreviewMode, movePending, moveCands, activeAb, highlightNodes]);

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
      return { label: '试玩掷骰', sub: 'DEMO', note: '只在本地挪棋子', ready: true, run: demoRoll };
    }
    if (heldCard) {
      return { label: '打出！', sub: battleView ? '战斗出牌' : '出牌', note: castSub, ready: held?.canRelease ?? true, run: releaseSelected };
    }
    if (heldSkillRow) {
      return { label: '释放！', sub: '发动技能', note: castSub, ready: !noSkill, run: releaseSelected };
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
      return { label: '应战', sub: '「不战」在快捷区', note: 'AskBattleC2S', ready: true, run: () => act({ action: 'askBattle', isBattle: true }) };
    }
    if (has('BattleChoiceC2S')) {
      return { label: '闪避', sub: '「硬抗」在快捷区', note: 'BattleChoiceC2S', ready: true, run: () => act({ action: 'battleChoice', dodge: true }) };
    }
    if (has('BattleThrowDiceC2S')) {
      return { label: '战斗掷骰', sub: 'DANGER', note: 'BattleThrowDiceC2S', ready: true, run: () => act({ action: 'battleDice' }) };
    }
    if (has('ThrowDiceC2S')) {
      return { label: '掷骰子', sub: 'GO GO GO', note: 'ThrowDiceC2S', ready: true, run: () => act({ action: 'throwDice' }) };
    }
    if (has('UseEffectCardC2S')) {
      return { label: '结束用牌', sub: '服务器掷骰', note: castSub, ready: true, run: () => act({ action: 'useEffectCard', cardId: 0 }) };
    }
    if (has('ChoiceDirectionC2S')) {
      return { label: '点棋盘', sub: '粉圈格 = 选方向', note: 'ChoiceDirectionC2S', ready: false, run: () => {} };
    }
    if (has('MoveC2S')) {
      return { label: '点棋盘', sub: '粉圈格 = 移动', note: 'MoveC2S', ready: false, run: () => {} };
    }
    if (myActions.length) {
      return {
        label: '待处理',
        sub: myActions[0].name || '协议',
        note: '在右侧「待处理」卡片里处理',
        ready: true,
        run: () => {
          document.getElementById('xs-pending')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
      };
    }
    const cur = Number(liveGame?.curPlayerId || 0);
    // pending 空但轮到我：服务端要等用牌窗口处理完才下发掷骰，这里直接补上
    if (!cur || cur === myId) {
      return { label: '掷骰子', sub: 'GO GO GO', note: '没有待处理协议', ready: true, run: () => act({ action: 'throwDice' }) };
    }
    return { label: '等待', sub: '对手行动中', note: `当前行动者 #${cur}`, ready: false, run: () => {} };
  })();

  const quick: QuickAction[] = (() => {
    if (isPreviewMode) return [];
    const out: QuickAction[] = [];
    // 战斗类先出：不应战 / 不闪避会把整局卡住
    if (has('AskBattleC2S')) {
      out.push({ key: 'ask', label: '应战', icon: '战', tone: 'danger', sub: 'AskBattleC2S{isBattle:true}', run: () => act({ action: 'askBattle', isBattle: true }) });
      out.push({ key: 'noask', label: '不战', icon: '避', tone: 'ghost', sub: 'AskBattleC2S{isBattle:false}', run: () => act({ action: 'askBattle', isBattle: false }) });
    }
    if (has('BattleChoiceC2S')) {
      out.push({ key: 'dodge', label: '闪避', icon: '闪', tone: 'danger', sub: 'BattleChoiceC2S{dodge:true}', run: () => act({ action: 'battleChoice', dodge: true }) });
      out.push({ key: 'tank', label: '硬抗', icon: '抗', tone: 'ghost', sub: 'BattleChoiceC2S{dodge:false}', run: () => act({ action: 'battleChoice', dodge: false }) });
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
          label: `走格 #${nid}${lbl && lbl !== '普通格' ? ` · ${lbl}` : ''}`,
          icon: '走',
          tone: 'main',
          sub: `${movePending.name} direction=${nid}`,
          run: () =>
            act({
              action: movePending.name === 'ChoiceDirectionC2S' ? 'choiceDirection' : 'move',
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
    if (has('NotifyStoryC2S')) out.push({ key: 'story', label: '继续剧情', icon: '剧', tone: 'info', run: () => act({ action: 'pveStory', index: 0 }) });
    return out;
  })();

  const note = (() => {
    if (isPreviewMode) return '演示模式：不会发送任何协议，「试玩掷骰」只在本地挪棋子。';
    if (battleView) return battleHintText;
    if (heldCard) {
      const ab = abilityOfCard(abilities, heldCard.cardId);
      const cond = ab ? abilitySummary(ab, pve) : '';
      return `${cond ? `条件：${cond} · ` : ''}点棋盘选目标，按右下角「打出」；Esc 放下`;
    }
    if (heldSkillRow) {
      const ab = abilityOfSkill(abilities, heldSkillRow.sid);
      const cond = ab ? abilitySummary(ab, pve) : '';
      return `${cond ? `条件：${cond} · ` : ''}选好目标后按「释放」，再点一次技能圆也可以；Esc 放下`;
    }
    if (directionBreak) return '方向卡生效：本次移动可以选来路（粉色圈包含身后那格）';
    if (quick.length) return '';
    if (!liveGame?.roomId) return '还没进房间：在右侧「房间」卡片里点「去网关开房 / 加房」';
    const a = myActions[0];
    if (a && (a.name === 'MoveC2S' || a.name === 'ChoiceDirectionC2S')) {
      return a.name === 'ChoiceDirectionC2S'
        ? '点棋盘上粉色虚线圈的格子选方向'
        : '点棋盘上粉色虚线圈的格子移动';
    }
    if (a) return `本步需要先完成「${a.name}」：在右侧「待处理」卡片里处理`;
    const cur = Number(liveGame?.curPlayerId || 0);
    const other = (liveGame?.players || []).find((p) => p.id === cur && !p.isSelf);
    if (other) return `等待 ${other.heroName || other.nick || other.id} 行动…`;
    return '等待服务器下发下一个动作…';
  })();

  // ------------------------------------------------------------ Esc 取消选中
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const el = e.target as HTMLElement | null;
      const tag = (el?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || el?.isContentEditable) return;
      clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clearSelection]);

  // ------------------------------------------------------------ 快捷指令（本地解析，不走 AI ws）
  const [cmdInput, setCmdInput] = useState('');
  function runCmd(e: React.FormEvent) {
    e.preventDefault();
    const cmd = cmdInput.trim();
    if (!cmd) return;
    setCmdInput('');
    if (cmd === 'roll' || cmd === 'dice') { act({ action: 'throwDice' }); return; }
    if (cmd === 'skip') { act({ action: 'useEffectCard', cardId: 0 }); return; }
    if (cmd === 'end') { act({ action: 'battleCard', cardUid: 0 }); return; }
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
  const displayPlayers = isPreviewMode ? demoPlayers : liveGame?.players || [];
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
    ? `${board?.mapTitle || '森秋幻境'} · 演示模式`
    : `${liveGame?.mapName || '等待进入对局'}${liveGame?.modeName ? ` · ${liveGame.modeName}` : ''}`;

  // 用牌 / 掷骰 / 移动 / 战斗出牌已由底部宽屏操作坞和棋盘原生承接，右侧不再弹出冗余提示框；
  // 只有商店、遗物、选卡、弃牌、应战、事件等真正需要选项面板的待处理协议才在右侧置顶展开。
  const DOCK_HANDLED_PROTOS = new Set([
    'UseEffectCardC2S',
    'ThrowDiceC2S',
    'MoveC2S',
    'ChoiceDirectionC2S',
    'BattleUseCardC2S',
  ]);
  const modalActions = myActions.filter((a) => !DOCK_HANDLED_PROTOS.has(String(a.name || '')));
  const aimingBoard = Boolean(!isPreviewMode && (movePending || (activeAb && activeAb.use === 'normal' && nodeActionMap.size > 0)));
  const selectedNodeSet = useMemo(() => new Set(pickedNodes), [pickedNodes]);
  const selectedUnitSet = useMemo(() => new Set(pickedUnits), [pickedUnits]);

  // 键盘快捷键：Esc 放下当前举起卡牌/技能；Space 触发主行动
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape' && (heldCardUid || heldSkillId)) {
        e.preventDefault();
        clearSelection();
      } else if (e.key === ' ' && main.ready && !busy) {
        e.preventDefault();
        main.run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [heldCardUid, heldSkillId, clearSelection, main, busy]);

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
      <div className="xs-play-grid">
        {/* 左主舞台：官方地格棋盘 + 紧贴下方的宽屏一体化手牌/目标/主行动坞 */}
        <div className="xs-stack">
          <BoardCanvas
            board={board}
            players={displayPlayers}
            monsters={displayMonsters}
            curPlayerId={isPreviewMode ? demoPlayers[demoStep % demoPlayers.length]?.id : liveGame?.curPlayerId}
            myPlayerId={isPreviewMode ? demoPlayers[0].id : liveGame?.myPlayerId}
            lastMove={isPreviewMode ? demoLastMove : liveGame?.lastMove}
            actionableByNode={nodeActionMap}
            aiming={aimingBoard}
            selectedNodeIds={selectedNodeSet}
            selectedUnitIds={selectedUnitSet}
            manifest={manifest}
            sceneOptions={sceneOptions}
            selectedPreviewScene={previewScene}
            onSelectPreviewScene={setPreviewScene}
            onNodeClick={onNodeClick}
            onTriggerNodeAction={(opt) => {
              const m = /^@(?:move|aim):(\d+)$/.exec(opt.id);
              if (m) onNodeClick(Number(m[1]));
            }}
            isPreviewMode={isPreviewMode}
          />

          {/* 宽屏一体化手牌 / 技能 / 选目标 / 主行动坞（紧贴棋盘下方，一屏直达） */}
          {(inMatch || isPreviewMode) && (
            <section className="xs-card xs-dock-card">
              <CardDock
                cards={isPreviewMode ? [] : dockCards}
                skills={isPreviewMode ? [] : dockSkills}
                held={isPreviewMode ? null : held}
                targetCandidates={isPreviewMode ? [] : targetCandidates}
                quickCast={quickCast}
                onToggleQuickCast={toggleQuickCast}
                onPickTargetCandidate={handlePickTargetCandidate}
                mainAction={main}
                quickActions={isPreviewMode ? [] : quick}
                phaseNote={note}
                castOpen={!isPreviewMode && castOpen}
                noSkill={noSkill}
                battle={!isPreviewMode && battleView}
                battleHint={battleHintText}
                battlePointLeft={pve ? battlePointLeft : null}
                battlePointLimit={pve ? battlePointLimit : null}
                handLimit={handLimit}
                busy={busy}
                onPickCard={pickCard}
                onPickSkill={pickSkill}
                onRelease={() => releaseSelected()}
                onCancelHeld={clearSelection}
                onClearTargets={clearTargets}
                onSkip={() => act({ action: 'useEffectCard', cardId: 0 })}
                onFinishBattle={finishBattleCards}
              />
            </section>
          )}
        </div>

        {/* 右侧紧凑战术栏：状态顶条 + 交互式待处理（商店/遗物/选将）+ 可直选角色的4人状态栏 + 事件轴 */}
        <div className="xs-stack">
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

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="xs-btn xs-btn-sm" onClick={refresh}>
                <RefreshCw size={12} />
                刷新
              </button>
              {isPreviewMode && inLiveRoom ? (
                <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" onClick={() => setForcePreview(false)}>
                  <Play size={12} />
                  切回真实对局
                </button>
              ) : null}
              {!isPreviewMode && hasLiveBoard ? (
                <button type="button" className="xs-btn xs-btn-sm" onClick={() => setForcePreview(true)}>
                  图鉴预览
                </button>
              ) : null}
              {!inLiveRoom ? (
                <a className="xs-btn xs-btn-sm xs-btn-primary" href={gateHref(sessionKey)}>
                  前往网关开房
                </a>
              ) : null}
              {!isPreviewMode && inLiveRoom ? (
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

            {debugOpen && !isPreviewMode && inLiveRoom ? (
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

          {!isPreviewMode ? (
            <RoomPhasePanel
              game={liveGame}
              me={mePlayer}
              heroes={heroes}
              heroNames={heroNames}
              sessionKey={sessionKey}
              busy={busy}
              onAct={act}
              onToast={toast}
            />
          ) : null}

          {!isPreviewMode && (modalActions.length > 0 || (debugOpen && myActions.length > 0)) ? (
            <div id="xs-pending">
              <PendingPanel
                actions={debugOpen ? myActions : modalActions}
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
          ) : null}

          {/* 四个角色实时状态与手牌（举起指人牌时直接点角色卡即可施放/选中） */}
          <section className="xs-card">
            <div className="xs-card-header" style={{ marginBottom: 8 }}>
              <div className="xs-card-title">
                <Users size={15} />
                <span>{displayPlayers.length || 4} 位角色实时状态</span>
              </div>
              {displayMonsters.length > 0 && (
                <span className="xs-badge warn">
                  <Swords size={12} />
                  怪物 {displayMonsters.length}
                </span>
              )}
            </div>

            <div className="xs-player-list">
              {displayPlayers.map((p, idx) => {
                const slotNum = typeof p.slot === 'number' ? p.slot + 1 : idx + 1;
                const color = playerColor(slotNum);
                const maxHp = Math.max(1, p.maxHp ?? 10);
                const hp = Math.max(0, p.hp ?? maxHp);
                const hpPct = Math.min(100, Math.round((hp / maxHp) * 100));
                const avatar = heroAvatarUrl(manifest, p.heroId);
                const name = heroTitle(manifest, p.heroId, p.heroName || p.nick);
                const atk = p.attack ?? p.atk ?? 1;
                const def = p.defense ?? p.def ?? 1;
                const isTurn = (isPreviewMode ? demoPlayers[demoStep % demoPlayers.length]?.id : liveGame?.curPlayerId) === p.id;
                const isMine = !isPreviewMode && liveGame?.myPlayerId === p.id;
                const hand = p.cards ?? p.hand ?? [];
                const isUnitTargetable = Boolean(
                  !isPreviewMode &&
                    activeAb &&
                    activeAb.use === 'normal' &&
                    activeAb.units &&
                    activeAb.units.max !== 0 &&
                    legalUnitIds.has(p.id),
                );
                const isUnitPicked = pickedUnits.includes(p.id);

                return (
                  <div
                    key={p.id || idx}
                    className={`xs-player-card ${isTurn ? 'active' : ''} ${isUnitTargetable ? 'targetable' : ''} ${isUnitPicked ? 'picked' : ''}`}
                    onClick={
                      isUnitTargetable
                        ? () =>
                            handlePickTargetCandidate({
                              kind: 'unit',
                              id: p.id,
                              label: `P${slotNum} ${name}`,
                              picked: isUnitPicked,
                              tone: isMine ? 'self' : 'player',
                            })
                        : undefined
                    }
                    title={isUnitTargetable ? (quickCast && isSingleTargetAb ? `点击直接对 ${name} 使用` : `点击选中 ${name} 为目标`) : undefined}
                  >
                    <div className="xs-player-top">
                      <div className="xs-player-who">
                        {avatar ? (
                          <img src={avatar} alt={name} className="xs-avatar" />
                        ) : (
                          <div
                            className="xs-avatar"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#fff',
                              background: color,
                              fontWeight: 800,
                              fontSize: 11,
                            }}
                          >
                            P{slotNum}
                          </div>
                        )}
                        <span className="xs-player-name" style={{ color }}>
                          P{slotNum} {name}
                        </span>
                        {isMine && <span className="xs-badge" style={{ padding: '1px 6px', fontSize: 10 }}>我</span>}
                        {isUnitTargetable && (
                          <span className={`xs-badge ${isUnitPicked ? 'ok' : ''}`} style={{ padding: '1px 7px', fontSize: 10 }}>
                            <Crosshair size={10} />
                            {isUnitPicked ? '已选中' : quickCast && isSingleTargetAb ? '点此直出' : '可选目标'}
                          </span>
                        )}
                      </div>
                      <span className="xs-player-stats">
                        #{p.nodeId ?? 0} · ★{p.star ?? 0} · {p.gold ?? 0}币 · ⚔{atk}/🛡{def}
                      </span>
                    </div>

                    <div className="xs-hp-row">
                      <div className="xs-hp-track">
                        <div className="xs-hp-fill" style={{ width: `${hpPct}%` }} />
                      </div>
                      <span className="xs-hp-text">HP {hp}/{maxHp}</span>
                    </div>

                    {hand.length > 0 && (
                      <div className="xs-hand-row">
                        {hand.map((card, cIdx) => {
                          const cName = card.name
                            || (card.cardId && manifest?.cardNames[String(card.cardId)]?.name)
                            || `卡#${card.cardId ?? cIdx}`;
                          // 出牌统一走上面的手牌区（多目标可选），这里只做信息展示
                          return (
                            <span key={`${cIdx}-${cName}`} className="xs-hand-tag">
                              {cName}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 关键事件轴 */}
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
        </div>
      </div>
    </TopNavShell>
  );
};
