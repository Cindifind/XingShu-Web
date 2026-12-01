import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Dices,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Swords,
  Users,
} from 'lucide-react';
import { BoardCanvas, heroTitle } from '../components/BoardCanvas';
import { TopNavShell } from '../components/TopNavShell';
import {
  api,
  useWebGateway,
  type ActionOption,
  type GameLogEntry,
  type GamePlayerSnapshot,
} from '../shared/api';
import {
  extractNodeActionMap,
  heroAvatarUrl,
  loadAssetManifest,
  loadBoardsCatalog,
  playerColor,
  resolveBoardFromLiveOrPreview,
  sceneDisplayName,
  type AssetManifest,
  type BoardsCatalog,
} from '../shared/boardEngine';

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
    heroName: '阿尔',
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
    heroId: 107,
    heroName: '娜蒂斯',
    nodeId: 18,
    hp: 9,
    maxHp: 9,
    star: 0,
    gold: 12,
    attack: 1,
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
    heroId: 109,
    heroName: '星魅琉华',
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

export const PlayPage: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const [sessionKey, setSessionKey] = useState<string>(() => params.get('key') || '');
  const [forcePreview, setForcePreview] = useState<boolean>(() => params.get('mode') === 'preview');
  const [previewScene, setPreviewScene] = useState<string>(() => params.get('scene') || 'Map_024');

  const { wsState, turn, logs, lastWsError, sendWsCommand } = useWebGateway(sessionKey);
  const [catalog, setCatalog] = useState<BoardsCatalog | null>(null);
  const [manifest, setManifest] = useState<AssetManifest | null>(null);
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [cmdInput, setCmdInput] = useState<string>('');

  // 本地演示移动状态（仅用于未进真房时的棋盘地格效果展示）
  const [demoStep, setDemoStep] = useState<number>(0);
  const [demoLastMove, setDemoLastMove] = useState<{ playerId: number; from: number; to: number } | null>(null);
  const [demoPlayers, setDemoPlayers] = useState<GamePlayerSnapshot[]>(DEMO_PLAYERS);
  const [demoLogs, setDemoLogs] = useState<GameLogEntry[]>([
    { seq: 1, t: 'init', msg: '游戏开始 · 森秋幻境（官方地格拓扑演示）' },
  ]);

  useEffect(() => {
    loadBoardsCatalog().then(setCatalog);
    loadAssetManifest().then(setManifest);
  }, []);

  const liveGame = turn?.game ?? null;
  const hasLiveBoard = Boolean(
    liveGame && ((liveGame.lands?.length || 0) > 0 || Object.keys(liveGame.mapNodes || {}).length > 0),
  );
  const isPreviewMode = forcePreview || !hasLiveBoard;

  const board = useMemo(
    () => resolveBoardFromLiveOrPreview(catalog, isPreviewMode ? null : liveGame, previewScene),
    [catalog, isPreviewMode, liveGame, previewScene],
  );

  // 当切换预览地图时重置演示棋子到该图的合法节点上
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

  const displayPlayers = isPreviewMode ? demoPlayers : liveGame?.players || [];
  const displayMonsters = isPreviewMode ? [] : liveGame?.monsters || [];
  const displayLogs = isPreviewMode ? demoLogs : logs;
  const displayOptions = isPreviewMode ? [] : turn?.options || [];
  const actionableByNode = useMemo(() => extractNodeActionMap(displayOptions), [displayOptions]);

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

  const handleDemoRoll = () => {
    if (!board || board.nodes.length === 0) return;
    const actorIdx = demoStep % demoPlayers.length;
    const actor = demoPlayers[actorIdx];
    const roll = Math.floor(Math.random() * 6) + 1;
    const fromId = actor.nodeId ?? board.nodes[0].id;
    const curIndex = Math.max(
      0,
      board.nodes.findIndex((n) => n.id === fromId),
    );
    const nextNode = board.nodes[(curIndex + roll) % board.nodes.length];
    const nextId = nextNode.id;

    setDemoPlayers((prev) => prev.map((p, i) => (i === actorIdx ? { ...p, nodeId: nextId } : p)));
    setDemoLastMove({ playerId: actor.id, from: fromId, to: nextId });
    setDemoStep((s) => s + 1);
    setDemoLogs((prev) => [
      ...prev.slice(-60),
      {
        seq: prev.length + 1,
        t: 'dice',
        msg: `P${actorIdx + 1} ${actor.heroName} 掷出 ${roll} 点：格 #${fromId} → 格 #${nextId}（${nextNode.label}）`,
      },
    ]);
  };

  const matchCardOption = (cardName?: string, idx?: number): ActionOption | undefined => {
    if (!displayOptions.length) return undefined;
    return displayOptions.find((o) => {
      const id = o.id.toLowerCase();
      if (typeof idx === 'number' && (id.endsWith(`:${idx}`) || id.includes(`card:${idx}`))) return true;
      return Boolean(cardName && o.desc.includes(cardName));
    });
  };

  const handleManualCmd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdInput.trim()) return;
    sendWsCommand(cmdInput.trim());
    setCmdInput('');
  };

  const roundNum = isPreviewMode ? Math.floor(demoStep / 4) + 1 : liveGame?.round || 0;
  const stageBadge = isPreviewMode ? '官方地格预览' : turn?.phase || 'idle';
  const mapSummary = isPreviewMode
    ? `${board?.mapTitle || '森秋幻境'} · 演示模式`
    : `${liveGame?.mapName || '等待进入对局'}${liveGame?.modeName ? ` · ${liveGame.modeName}` : ''}`;

  return (
    <TopNavShell
      activeTab={isPreviewMode && !hasLiveBoard ? 'preview' : 'play'}
      sessionKey={sessionKey}
      onSessionChange={setSessionKey}
      wsState={wsState}
      connectedNick={turn?.nick}
      connectedOnline={turn?.connected}
      onSendCmd={sendWsCommand}
    >
      <div className="xs-play-grid">
        {/* 左主区：官方地格 SVG 棋盘（对齐截图 2 左侧核心画布） */}
        <div className="xs-stack">
          <BoardCanvas
            board={board}
            players={displayPlayers}
            monsters={displayMonsters}
            curPlayerId={isPreviewMode ? demoPlayers[demoStep % demoPlayers.length]?.id : liveGame?.curPlayerId}
            myPlayerId={isPreviewMode ? demoPlayers[0].id : liveGame?.myPlayerId}
            lastMove={isPreviewMode ? demoLastMove : liveGame?.lastMove}
            actionableByNode={actionableByNode}
            manifest={manifest}
            sceneOptions={sceneOptions}
            selectedPreviewScene={previewScene}
            onSelectPreviewScene={setPreviewScene}
            onTriggerNodeAction={(opt) => sendWsCommand(opt.id)}
            isPreviewMode={isPreviewMode}
          />
        </div>

        {/* 右侧控制与状态栏（对齐截图 2 右侧：局势概览 + 四角色状态与手牌 + 关键事件轴） */}
        <div className="xs-stack">
          {/* Card 1: 局势概览与实时行动指令 */}
          <section className="xs-card">
            <div className="xs-card-header" style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="xs-badge">{stageBadge}</span>
                <strong style={{ fontSize: 15 }}>
                  {isPreviewMode ? '棋盘演示中' : hasLiveBoard ? '实时对局接管中' : '等待进入对局'}
                </strong>
              </div>
              <span className="xs-subtext">第 {roundNum} 轮</span>
            </div>

            <div className="xs-subtext" style={{ marginBottom: 10 }}>
              {mapSummary}
            </div>

            {isPreviewMode ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="xs-btn xs-btn-primary" onClick={handleDemoRoll}>
                  <Dices size={14} />
                  试玩掷骰走格
                </button>
                {hasLiveBoard ? (
                  <button type="button" className="xs-btn" onClick={() => setForcePreview(false)}>
                    <Play size={14} />
                    切回当前真实对局
                  </button>
                ) : (
                  <a href={`/?key=${encodeURIComponent(sessionKey)}`} className="xs-btn">
                    前往网关登录开房
                  </a>
                )}
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="xs-btn xs-btn-sm" onClick={() => sendWsCommand('map')}>
                    <RefreshCw size={12} />
                    同步地图
                  </button>
                  <button type="button" className="xs-btn xs-btn-sm" onClick={() => api.aiViewWeb(sessionKey)}>
                    刷新快照
                  </button>
                  <button type="button" className="xs-btn xs-btn-sm" onClick={() => setForcePreview(true)}>
                    切到预览图鉴
                  </button>
                </div>

                {displayOptions.length > 0 ? (
                  <div className="xs-action-deck">
                    {displayOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className="xs-action-btn"
                        onClick={() => sendWsCommand(opt.id)}
                        title={`发送指令: ${opt.id}`}
                      >
                        <Sparkles size={12} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                        {opt.desc || opt.id}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="xs-subtext" style={{ marginTop: 8 }}>
                    {turn?.waiting ? '等待其他玩家或服务端回合推进...' : turn?.note || '当前无可操作选项'}
                  </div>
                )}

                <form onSubmit={handleManualCmd} style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                  <input
                    className="xs-input"
                    placeholder="快捷指令，如 roll / mv:15 / end"
                    value={cmdInput}
                    onChange={(e) => setCmdInput(e.target.value)}
                  />
                  <button type="submit" className="xs-btn xs-btn-sm xs-btn-primary">
                    <Send size={12} />
                    发送
                  </button>
                </form>
              </>
            )}

            {lastWsError && (
              <div className="xs-badge warn" style={{ marginTop: 8 }}>
                {lastWsError}
              </div>
            )}
          </section>

          {/* Card 2: 当前四位角色实时状态与手牌（对齐截图 2 样式） */}
          <section className="xs-card">
            <div className="xs-card-header">
              <div className="xs-card-title">
                <Users size={16} />
                <span>当前{displayPlayers.length || 4}位角色实时状态与手牌</span>
              </div>
              {displayMonsters.length > 0 && (
                <span className="xs-badge warn">
                  <Swords size={12} />
                  场上怪物 {displayMonsters.length}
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

                return (
                  <div key={p.id || idx} className={`xs-player-card ${isTurn ? 'active' : ''}`}>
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
                      </div>
                      <span className="xs-player-stats">
                        格#{p.nodeId ?? 0} · ★{p.star ?? 0} · {p.gold ?? 0}币 · ⚔ {atk} / 🛡 {def}
                      </span>
                    </div>

                    <div className="xs-hp-row">
                      <div className="xs-hp-track">
                        <div className="xs-hp-fill" style={{ width: `${hpPct}%` }} />
                      </div>
                      <span className="xs-hp-text">
                        HP {hp}/{maxHp}
                      </span>
                    </div>

                    {p.hand && p.hand.length > 0 && (
                      <div className="xs-hand-row">
                        {p.hand.map((card, cIdx) => {
                          const cName =
                            card.name ||
                            (card.cardId && manifest?.cardNames[String(card.cardId)]?.name) ||
                            `卡#${card.cardId ?? card.id ?? cIdx}`;
                          const opt = isMine ? matchCardOption(cName, card.idx ?? cIdx) : undefined;
                          return (
                            <button
                              key={`${cIdx}-${cName}`}
                              type="button"
                              disabled={!opt}
                              onClick={() => opt && sendWsCommand(opt.id)}
                              className={`xs-hand-tag ${opt ? 'clickable' : ''}`}
                              style={{ cursor: opt ? 'pointer' : 'default' }}
                            >
                              {cName}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Card 3: 关键事件轴 */}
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
