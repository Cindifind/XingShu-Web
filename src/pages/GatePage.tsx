import { useRoomCreation } from '../components/useRoomCreation';
import { useGameAudio, AudioSettings } from '../components/GameAudio';
import React, { useEffect, useState } from 'react';
import {
  Compass,
  DoorOpen,
  Gamepad2,
  RefreshCw,
  Users,
} from 'lucide-react';
import { TopNavShell } from '../components/TopNavShell';
import { api, useGameLive, type RoomOptionsResponse } from '../shared/api';
import { authToken } from '../shared/auth';
import { playHref } from '../shared/links';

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
  const [feedback, setFeedback] = useState<string>('');
  const [authIdentityLabel, setAuthIdentityLabel] = useState<string>('');

  useEffect(() => {
    // 没 token 时所有接口都是 401；保存 / 换绑 token 后 AuthTokenPanel 会重载页面
    if (!authToken()) return;
    api.getRoomOptions().then((res) => {
      if (res.ok) setOptionsData(res);
    }).catch(() => {});
    api.getState(sessionKey).then((st) => {
      if (!st || st.error) return;
      if (st.authUid) {
        const parts = [st.authNick || '已授权账号', `UID ${st.authUid}`];
        if (st.authPlatform) parts.push(st.authPlatform);
        setAuthIdentityLabel(parts.join(' · '));
      }
    }).catch(() => {});
  }, [sessionKey]);


  const {createForm}=useRoomCreation(live,optionsData);
  const handleExitRoom = () => {
    setFeedback('');
    void live.act({ action: 'exitRoom', exitType: 3 }).then((err) => {
      if (err) setFeedback(err);
    });
  };

  const inRoom = Boolean(game && game.roomId > 0);
  const team = game?.matchTeam;
  useEffect(()=>{
    if (!feedback || inRoom) return;
    const timer = window.setTimeout(()=>setFeedback(''),5000);
    return ()=>clearTimeout(timer);
  },[feedback,inRoom]);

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
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>联机设置</h1>
            <span className={`xs-badge ${connected ? 'ok' : 'warn'}`}>
              {connected ? `已在线 · ${snapshot?.phase || 'lobby'}` : '未登录官方服'}
            </span>
            {inRoom ? <span className="xs-badge">当前房间 #{game?.roomId}</span> : null}
          </div>
          <p className="xs-subtext" style={{ margin: '5px 0 0' }}>
            登录后点击「实时对局」，进入房间大厅或继续已有对局。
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
            进入实时对局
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
              {authIdentityLabel && authIdentityLabel + ' · '}
              打开星枢免密链接可自动上线，也可使用 AuthToken 和手机号密码登录。
            </span>
            <button
              type="button"
              className="xs-btn xs-btn-primary"
              onClick={() => window.dispatchEvent(new Event('xingshu:open-login'))}
            >
              密码登录 / 切换令牌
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
        {createForm}
        {/* 右栏：当前房间状态 + 官方实时大厅查房 + 棋盘预览快捷入口 */}
        <div className="xs-stack">
          <section className="xs-card">
            <div className="xs-card-header">
              <div className="xs-card-title">
                <Users size={16} />
                <span>当前网关房间状态</span>
              </div>
              <span className={`xs-badge ${inRoom ? 'ok' : 'neutral'}`}>
                {inRoom ? `房间 #${game?.roomId} · ${snapshot?.roomStateText || '等待中'}` : team ? (team.state===2?'正在匹配':'已组队') : connected ? '大厅待命' : '未连接'}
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
                {team ? '匹配队伍 #'+team.id+' · 点击「实时对局」返回队伍。' : '点击「实时对局」可创建或加入房间、组队匹配。'}
              </div>
            )}
          </section>

          <button type="button" className="xs-btn xs-btn-primary" disabled={!connected}
            onClick={()=>window.location.assign(playHref(sessionKey))}>
            <Users size={16}/>{inRoom?'返回房间':team?'返回匹配队伍':'进入房间大厅'}
          </button>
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
