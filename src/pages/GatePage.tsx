import { useGameAudio, AudioSettings } from '../components/GameAudio';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  DoorOpen,
  Gamepad2,
  Lock,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { TopNavShell } from '../components/TopNavShell';
import { api, useGameLive, type LobbyRoomItem, type RoomOptionsResponse } from '../shared/api';
import { authToken } from '../shared/auth';
import { playHref } from '../shared/links';

const DIFFICULTIES = [
  { id: 0, label: '普通' },
  { id: 1, label: '困难' },
  { id: 2, label: '噩梦' },
  { id: 3, label: '疯狂' },
];

const THINK_TIMES = [
  { id: 1, label: '短' },
  { id: 2, label: '中' },
  { id: 3, label: '长' },
];

const GAME_SPEEDS = [
  { id: 1, label: '普通' },
  { id: 2, label: '快速' },
];

const UPGRADES = [
  { id: 1, label: '简单 (15/30/50)' },
  { id: 2, label: '普通 (20/40/60)' },
  { id: 3, label: '困难 (20/40/70)' },
];

const PREVIEW_SHORTCUTS = [
  { scene: 'Map_024', label: '森秋幻境 (56格)' },
  { scene: 'Map_010', label: '水乡古镇 (56格)' },
  { scene: 'Map_023', label: '异变图书馆 (42格)' },
  { scene: 'Map_008', label: '御魂庆典 (65格)' },
  { scene: 'Map_012', label: '魔法学院 (48格)' },
  { scene: 'Map_016', label: '幽魂暗巷 (42格)' },
  { scene: 'Map_005', label: '樱花小镇 (81格)' },
];

export const GatePage: React.FC = () => {
  const [sessionKey, setSessionKey] = useState<string>(() => {
    const u = new URLSearchParams(window.location.search);
    return u.get('key') || '';
  });
  // 开房页也不再连 AI 的 /api/web/ws：SSE 通知 + GET /api/game 快照 + POST /api/act
  const live = useGameLive(sessionKey);
  const snapshot = live.snapshot;
  const game = live.game;
  useGameAudio(game);
  const connected = Boolean(snapshot?.connected);
  const busy = live.busy;
  const story = game?.pending?.find(p => p.name === 'NotifyStoryC2S' && p.isMine && p.sn);

  const [optionsData, setOptionsData] = useState<RoomOptionsResponse | null>(null);
  const [mode, setMode] = useState<number>(4);
  const [mapId, setMapId] = useState<number>(82017);
  const [difficulty, setDifficulty] = useState<number>(0);
  const [timePlan, setTimePlan] = useState<number>(2);
  const [speedType, setSpeedType] = useState<number>(2);
  const [upgradePlan, setUpgradePlan] = useState<number>(1);
  const [roomLabel, setRoomLabel] = useState<number>(0);
  const [password, setPassword] = useState<string>('');
  const [roomName, setRoomName] = useState<string>('');
  const [skipStory, setSkipStory] = useState<boolean>(true);

  const [lobbyMode, setLobbyMode] = useState<number>(4);
  const [lobbyRooms, setLobbyRooms] = useState<LobbyRoomItem[]>([]);
  const [lobbyBusy, setLobbyBusy] = useState<boolean>(false);
  const [joinRoomIdInput, setJoinRoomIdInput] = useState<string>('');
  const [joinPwdInput, setJoinPwdInput] = useState<string>('');
  const [feedback, setFeedback] = useState<string>('');
  const [creating, setCreating] = useState<boolean>(false);
  const [authLoginBusy, setAuthLoginBusy] = useState<boolean>(false);
  const [canExternalLogin, setCanExternalLogin] = useState<boolean>(false);
  const [authIdentityLabel, setAuthIdentityLabel] = useState<string>('');

  useEffect(() => {
    // 没 token 时所有接口都是 401；保存 / 换绑 token 后 AuthTokenPanel 会重载页面
    if (!authToken()) return;
    api.getRoomOptions().then((res) => {
      if (res.ok) setOptionsData(res);
    }).catch(() => {});
    api.getState(sessionKey).then((st) => {
      if (!st || st.error) return;
      setCanExternalLogin(Boolean(st.canExternalLogin));
      if (st.authUid) {
        const parts = [st.authNick || '已授权账号', `UID ${st.authUid}`];
        if (st.authPlatform) parts.push(st.authPlatform);
        setAuthIdentityLabel(parts.join(' · '));
      }
    }).catch(() => {});
  }, [sessionKey]);

  const handleQuickAuthConnect = async () => {
    setAuthLoginBusy(true);
    setFeedback('');
    try {
      const res = await api.loginAuth('');
      if (res.ok) {
        const actualKey = String(res.key || (res.uid ? `uid${res.uid}` : sessionKey));
        if (actualKey && actualKey !== sessionKey) setSessionKey(actualKey);
        setFeedback('已通过星枢授权连接官方服，正在同步状态...');
        window.setTimeout(() => live.refresh(), 800);
      } else {
        setFeedback(String(res.error || res.message || res.msg || '免密上线失败'));
      }
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setAuthLoginBusy(false);
    }
  };

  // 大厅列表只走 GET /api/.../rooms（点「刷新列表」拉取），不再依赖 WS 推送

  const modes = optionsData?.modes || [];
  const currentModeSpec = useMemo(() => modes.find((m) => m.id === mode) || null, [modes, mode]);
  const modeMaps = useMemo(
    () => (optionsData?.maps || []).filter((m) => m.mode === mode),
    [optionsData, mode],
  );
  const selectedMapSpec = useMemo(
    () => modeMaps.find((m) => m.id === mapId) || modeMaps[0] || null,
    [modeMaps, mapId],
  );

  const handleSelectMode = (nextModeId: number) => {
    setMode(nextModeId);
    setRoomLabel(0);
    const def = optionsData?.defaultMap?.[String(nextModeId)];
    const candidates = (optionsData?.maps || []).filter((m) => m.mode === nextModeId);
    if (def && candidates.some((m) => m.id === def)) {
      setMapId(def);
    } else if (candidates.length > 0) {
      setMapId(candidates[0].id);
    }
    const spec = modes.find((m) => m.id === nextModeId);
    if (spec?.kind === 'pve') {
      setDifficulty(0);
    } else if (spec) {
      setUpgradePlan(spec.defaultUpgrade || 1);
    }
  };

  const handleCreateRoom = async () => {
    setCreating(true);
    setFeedback('');
    try {
      const err = await live.act({
        action: 'createRoom',
        mode,
        mapId,
        difficulty,
        timePlan,
        speedType,
        upgradePlan,
        roomLabel,
        password,
        name: roomName.trim() || undefined,
        skipStory: Boolean(selectedMapSpec?.hasStory && skipStory),
      });
      if (err) {
        setFeedback(err);
        return;
      }
      // 建好房直接进对局页：准备 / 选英雄 / 开局都在那边的房间面板里
      setFeedback('房间已创建，正在进入对局页...');
      window.setTimeout(() => {
        window.location.href = playHref(sessionKey);
      }, 600);
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setCreating(false);
    }
  };

  const refreshLobby = async (targetMode: number = lobbyMode) => {
    setLobbyMode(targetMode);
    setLobbyBusy(true);
    setFeedback('');
    try {
      const res = await api.getRooms(sessionKey, targetMode);
      if (res.ok) {
        setLobbyRooms(res.rooms || []);
      } else {
        setFeedback(res.error || '查房失败（请先登录账号）');
      }
    } catch (err) {
      setFeedback(String(err));
    } finally {
      setLobbyBusy(false);
    }
  };

  const handleJoinRoom = async (roomId: number, pwd: string) => {
    setFeedback('');
    const err = await live.act({ action: 'joinRoom', roomId, password: pwd });
    if (err) {
      setFeedback(err);
      return;
    }
    setFeedback(`已加入房间 #${roomId}，正在进入对局页...`);
    window.setTimeout(() => {
      window.location.href = playHref(sessionKey);
    }, 600);
  };

  /** 开局：POST /api/act 成功后直接跳转对局页（/app/play） */
  const handleStart = async () => {
    setFeedback('');
    const err = await live.act({ action: 'start' });
    if (err) {
      setFeedback(err);
      return;
    }
    setFeedback('对局已开始，正在进入棋盘...');
    window.setTimeout(() => {
      window.location.href = playHref(sessionKey);
    }, 600);
  };

  const handleReady = () => {
    setFeedback('');
    void live.act({ action: 'ready', isReady: true }).then((err) => {
      if (err) setFeedback(err);
    });
  };

  const handleExitRoom = () => {
    setFeedback('');
    void live.act({ action: 'exitRoom', exitType: 3 }).then((err) => {
      if (err) setFeedback(err);
    });
  };

  const inRoom = Boolean(game && game.roomId > 0);

  return (
    <TopNavShell
      activeTab="gate"
      sessionKey={sessionKey}
      onSessionChange={setSessionKey}
      wsState={live.sseState}
      linkKind="sse"
      connectedNick={snapshot?.nick}
      connectedOnline={connected}
    >
      {/* 顶部控制条（对齐截图 1 头部概览） */}
      <section className="xs-card xs-gate-banner">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>网页联机开房 · 实时协议网关</h1>
            <span className={`xs-badge ${connected ? 'ok' : 'warn'}`}>
              {connected ? `已在线 · ${snapshot?.phase || 'lobby'}` : '未登录官方服'}
            </span>
            {inRoom ? <span className="xs-badge">当前房间 #{game?.roomId}</span> : null}
          </div>
          <p className="xs-subtext" style={{ margin: '5px 0 0' }}>
            直接通过 Java 协议网关建立官方房间、实时查房与无客户端网页/AI 控制；可随时前往「实时对局」查看官方地格棋盘。
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="xs-btn" onClick={live.refresh}>
            <RefreshCw size={14} />
            刷新状态
          </button>
          <a href={playHref(sessionKey, { preview: true })} className="xs-btn">
            <Compass size={14} />
            预览官方地格棋盘
          </a>
          <a href={playHref(sessionKey)} className="xs-btn xs-btn-primary">
            <Gamepad2 size={14} />
            进入网页对局棋盘
          </a>
        </div>
      </section>
      <AudioSettings />

      {/* 页面不需要登录也能看：登录入口支持星枢免密一键上线或弹窗登录 */}
      {!connected && (
        <section className="xs-card" style={{ background: 'var(--xs-8)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13, color: 'var(--xs-2)' }}>
              {authToken() ? '已绑定星枢授权，尚未连接官方服' : '未绑定 AuthToken'}
            </strong>
            <span className="xs-subtext">
              {authToken()
                ? canExternalLogin
                  ? `${authIdentityLabel ? `${authIdentityLabel} · ` : ''}点击右侧按钮即可免密全渠道一键连接官方服。`
                  : '点「登录官方服」使用星枢一键上线或手机号密码连接。'
                : '在星枢 QQ 机器人私聊发送「趴网页」即可获取专属直连入口或 AuthToken。'}
            </span>
            {authToken() && canExternalLogin && (
              <button
                type="button"
                className="xs-btn xs-btn-primary"
                onClick={handleQuickAuthConnect}
                disabled={authLoginBusy}
              >
                {authLoginBusy ? '正在连接...' : '星枢授权一键上线'}
              </button>
            )}
            <button
              type="button"
              className={`xs-btn ${authToken() && canExternalLogin ? '' : 'xs-btn-primary'}`}
              onClick={() => window.dispatchEvent(new Event('xingshu:open-login'))}
            >
              {authToken() ? '切换令牌 / 备用登录' : '填写 AuthToken'}
            </button>
          </div>
        </section>
      )}

      {(feedback || live.lastError) && (
        <div className="xs-card" style={{ padding: '10px 14px', borderColor: 'rgba(var(--xs-3-rgb), 0.35)' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--xs-2)' }}>
            {feedback || live.lastError}
          </span>
        </div>
      )}

      <div className="xs-gate-grid">
        {/* 左栏：网页创建房间配置（还原截图 1 左侧卡片） */}
        <section className="xs-card">
          <div className="xs-card-header">
            <div className="xs-card-title">
              <SlidersHorizontal size={16} />
              <span>网页创建房间配置</span>
            </div>
            <span className="xs-subtext">
              {modes.length} 种官方现役玩法 · {optionsData?.maps.length || 0} 张地图
            </span>
          </div>

          <div className="xs-section-label">1. 对局模式（官方实装入口）</div>
          <div className="xs-mode-grid">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`xs-mode-tile ${mode === m.id ? 'active' : ''}`}
                onClick={() => handleSelectMode(m.id)}
              >
                <div className="xs-mode-name">
                  <span>{m.name}</span>
                  {m.seasonal ? <span className="xs-badge warn" style={{ padding: '1px 6px', fontSize: 10 }}>限时</span> : null}
                </div>
                <div className="xs-mode-sub">{m.kind === 'pve' ? 'PVE 合作' : 'PVP 对战'}</div>
              </button>
            ))}
          </div>

          <div className="xs-section-label">2. 游玩地图（{modeMaps.length} 张可用）</div>
          <div className="xs-pill-wrap">
            {modeMaps.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`xs-choice-pill ${mapId === m.id ? 'active' : ''}`}
                onClick={() => setMapId(m.id)}
              >
                {m.name}
              </button>
            ))}
          </div>

          {currentModeSpec?.hasDifficulty && (
            <>
              <div className="xs-section-label">3. 合作难度</div>
              <div className="xs-seg-group" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`xs-seg-btn ${difficulty === d.id ? 'active' : ''}`}
                    onClick={() => setDifficulty(d.id)}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <div className="xs-subtext" style={{ marginTop: 6 }}>
                注意：网关实测 PVE 建房参数会由服务端自动校准为官方可接受的普通初始配置（防 10010 ConfigErr）。
              </div>
            </>
          )}

          {currentModeSpec?.hasUpgrade && (
            <>
              <div className="xs-section-label">3. 星币升星线</div>
              <div className="xs-seg-group" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                {UPGRADES.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    className={`xs-seg-btn ${upgradePlan === u.id ? 'active' : ''}`}
                    onClick={() => setUpgradePlan(u.id)}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 4 }}>
            <div>
              <div className="xs-section-label">思考时间</div>
              <div className="xs-seg-group" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                {THINK_TIMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`xs-seg-btn ${timePlan === t.id ? 'active' : ''}`}
                    onClick={() => setTimePlan(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="xs-section-label">对局速度</div>
              <div className="xs-seg-group" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
                {GAME_SPEEDS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`xs-seg-btn ${speedType === s.id ? 'active' : ''}`}
                    onClick={() => setSpeedType(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="xs-section-label">房间标签</div>
          <div className="xs-pill-wrap">
            {(currentModeSpec?.labels || ['无标签']).map((lbl, idx) => (
              <button
                key={lbl}
                type="button"
                className={`xs-choice-pill ${roomLabel === idx ? 'active' : ''}`}
                onClick={() => setRoomLabel(idx)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px', gap: 10, marginTop: 12 }}>
            <input
              className="xs-input"
              placeholder="自定义房间标题（留空默认模式·地图）"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
            />
            <input
              className="xs-input"
              placeholder="房间密码（可选）"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {selectedMapSpec?.hasStory && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12 }}>
              <input type="checkbox" checked={skipStory} onChange={(e) => setSkipStory(e.target.checked)} />
              跳过剧情动画（仅剧情图可用）
            </label>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button
              type="button"
              className="xs-btn xs-btn-primary"
              style={{ flex: 1 }}
              disabled={!connected || creating || busy}
              onClick={handleCreateRoom}
            >
              <Play size={14} />
              {creating ? '正在创建...' : connected ? '创建房间并进入对局页' : '请先登录官方服后建房'}
            </button>
            <a href={playHref(sessionKey)} className="xs-btn">
              实时棋盘
              <ArrowRight size={14} />
            </a>
          </div>
        </section>

        {/* 右栏：当前房间状态 + 官方实时大厅查房 + 棋盘预览快捷入口 */}
        <div className="xs-stack">
          <section className="xs-card">
            <div className="xs-card-header">
              <div className="xs-card-title">
                <Users size={16} />
                <span>当前网关房间状态</span>
              </div>
              <span className={`xs-badge ${inRoom ? 'ok' : 'neutral'}`}>
                {inRoom ? `房间 #${game?.roomId} · ${snapshot?.roomStateText || '等待中'}` : connected ? '大厅待命' : '未连接'}
              </span>
            </div>

            {inRoom && game ? (
              <div className="xs-stack" style={{ gap: 10 }}>
                <div className="xs-subtext">
                  {game.modeName || `模式 ${game.mode}`} · {game.mapName || `地图 ${game.mapId}`} · 第 {game.round || 0} 轮
                </div>
                <div className="xs-pill-wrap">
                  {(game.players || []).map((p, idx) => (
                    <span key={p.id || idx} className="xs-badge">
                      P{(p.slot ?? idx) + 1} {p.nick || p.heroName || `玩家${idx + 1}`}
                      {p.id === game.myPlayerId ? ' (我)' : ''}
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={handleReady}>
                    准备
                  </button>
                  <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={handleStart}>
                    <Play size={13} />
                    开始对局
                  </button>
                  <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={handleExitRoom}>
                    <DoorOpen size={13} />
                    退房
                  </button>
                  <a href={playHref(sessionKey)} className="xs-btn xs-btn-sm">
                    打开实时棋盘 →
                  </a>
                </div>

                {story && (
                  <button type="button" className="xs-btn xs-btn-primary" disabled={busy}
                    onClick={() => void live.act({ action: 'pveStory', index: 0, expectedSn: story.sn })
                      .then(err => setFeedback(err || '已请求跳过剧情，等待其他玩家'))}>
                    跳过剧情
                  </button>
                )}
                {/* 选英雄 / 选皮肤 / 局内出牌统一去对局页做，这里只同步进度 */}
                {(game.pending?.length || 0) > 0 && (
                  <div>
                    <div className="xs-section-label">当前待处理（{game.pending.length}）</div>
                    <div className="xs-pill-wrap">
                      {game.pending.slice(0, 6).map((p, idx) => (
                        <span key={`${p.name || p.proto || 'pending'}-${p.sn ?? idx}`} className="xs-badge">
                          {p.name || p.proto || `#${p.id}`}
                          {p.isMine ? ' · 待我处理' : ''}
                        </span>
                      ))}
                    </div>
                    <div className="xs-subtext" style={{ marginTop: 6 }}>
                      选英雄 / 出牌 / 选目标都在实时对局页完成，这里不再走 AI 的 options 通道。
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--xs-8)', fontSize: 12.5, color: 'var(--xs-muted)' }}>
                {'尚未进入房间。在左侧创建房间或从下方实时大厅加入房间后，会自动跳到「实时对局」页准备与开局。'}
              </div>
            )}
          </section>

          <section className="xs-card">
            <div className="xs-card-header">
              <div className="xs-card-title">
                <Search size={16} />
                <span>官方实时大厅查房</span>
              </div>
              <button
                type="button"
                className="xs-btn xs-btn-sm"
                disabled={!connected || lobbyBusy}
                onClick={() => refreshLobby(lobbyMode)}
              >
                <RefreshCw size={13} />
                {lobbyBusy ? '刷新中...' : '刷新列表'}
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px auto', gap: 8, marginBottom: 10 }}>
              <input
                className="xs-input"
                placeholder="输入官方房间号直接加入..."
                value={joinRoomIdInput}
                onChange={(e) => setJoinRoomIdInput(e.target.value)}
              />
              <input
                className="xs-input"
                placeholder="密码(可选)"
                value={joinPwdInput}
                onChange={(e) => setJoinPwdInput(e.target.value)}
              />
              <button
                type="button"
                className="xs-btn xs-btn-primary"
                disabled={!connected || !joinRoomIdInput.trim()}
                onClick={() => handleJoinRoom(Number(joinRoomIdInput.trim()), joinPwdInput)}
              >
                加入房间
              </button>
            </div>

            <div className="xs-pill-wrap" style={{ marginBottom: 10 }}>
              {modes.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`xs-choice-pill ${lobbyMode === m.id ? 'active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: 11.5 }}
                  onClick={() => refreshLobby(m.id)}
                  disabled={!connected}
                >
                  {m.name}
                </button>
              ))}
            </div>

            <div className="xs-room-list">
              {lobbyRooms.length === 0 ? (
                <div className="xs-subtext" style={{ padding: '14px 4px', textAlign: 'center' }}>
                  {connected ? '点击模式标签或「刷新列表」拉取官方大厅实时房间' : '登录后即可拉取实时大厅房间列表'}
                </div>
              ) : (
                lobbyRooms.map((r) => (
                  <div key={r.roomId} className="xs-room-item">
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>
                        房间 {r.roomId}{' '}
                        {r.isPwd ? <Lock size={12} style={{ verticalAlign: 'middle', color: 'var(--xs-3)' }} /> : null}{' '}
                        <span className="xs-badge" style={{ marginLeft: 4 }}>{r.playerCount}/4</span>
                      </div>
                      <div className="xs-subtext">
                        #{r.roomId} · {r.mapName || `地图 ${r.mapId}`} · {r.modeName}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="xs-btn xs-btn-sm"
                      onClick={() => handleJoinRoom(r.roomId, joinPwdInput)}
                    >
                      加入
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="xs-card">
            <div className="xs-card-header">
              <div className="xs-card-title">
                <Compass size={16} />
                <span>官方地格棋盘快速预览</span>
              </div>
              <span className="xs-subtext">无需登录即可查看 28 张官方网格</span>
            </div>
            <div className="xs-pill-wrap">
              {PREVIEW_SHORTCUTS.map((item) => (
                <a
                  key={item.scene}
                  href={playHref(sessionKey, { preview: true, scene: item.scene })}
                  className="xs-choice-pill"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </section>
        </div>
      </div>
    </TopNavShell>
  );
};
