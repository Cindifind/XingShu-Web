import React from 'react';
import { DoorOpen, Play, Plus, Users } from 'lucide-react';

import type { GamePlayerSnapshot, GameSnapshot } from '../shared/api';
import { gateHref } from '../shared/links';

/**
 * 房间阶段面板（React 版）。
 *
 * <p>对局之外的所有「点一下就能往下走」的状态机都在这里：
 *  · 没有房间 → 回网关建房 / 加房（GatePage 已经有完整表单，这里只给入口）；
 *  · state=1  → 准备 / 开局 / 退出；
 *  · state=10 由独立的 HeroPick 选人界面处理；
 *  · state=15/20 → 确认皮肤 + 上报加载 100%；
 *  · state=30 → 结算后退出房间。
 *
 * <p>所有这些动作都走 /api/act（网关自动补 info.sn），不依赖 AI 的 options。
 */
export interface RoomPhasePanelProps {
  game: GameSnapshot | null;
  me: GamePlayerSnapshot | null;
  heroNames: Record<string, string> | null;
  sessionKey: string;
  busy: boolean;
  onAct: (body: Record<string, unknown>) => void;
  onToast: (msg: string) => void;
}

export const RoomPhasePanel: React.FC<RoomPhasePanelProps> = ({
  game,
  me,
  heroNames,
  sessionKey,
  busy,
  onAct,
  onToast,
}) => {
  const state = Number(game?.state || 0);
  const roomId = Number(game?.roomId || 0);
  const inMatch = state === 25;
  if (inMatch || state === 10) return null;

  const isReady = Boolean(me?.ready);
  const curHero = Number(me?.heroId || 0);
  const goCreate = () => {
    window.location.href = gateHref(sessionKey);
  };

  const head = (
    <div className="xs-card-header" style={{ marginBottom: 6 }}>
      <div className="xs-card-title">
        {roomId ? <Users size={16} /> : <Plus size={16} />}
        <span>{roomId ? `房间 #${roomId}` : '还没有进房间'}</span>
      </div>
      <span className="xs-badge neutral">
        {roomId ? `state=${state}` : '大厅'}
      </span>
    </div>
  );

  if (!roomId) {
    return (
      <section className="xs-card">
        {head}
        <p className="xs-act-hint">选模式建房 / 加入别人的房间在网关页完成，建好之后回到本页就能直接准备、选英雄。</p>
        <div className="xs-act-row">
          <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" onClick={goCreate}>
            <DoorOpen size={12} />
            去网关开房 / 加房
          </button>
        </div>
      </section>
    );
  }

  let body: React.ReactNode = null;
  if (state === 1 || state === 0) {
    body = (
      <>
        <p className="xs-act-hint">
          {game?.mapName || '等待地图信息'}
          {game?.modeName ? ` · ${game.modeName}` : ''}
          {game?.watchCode ? ` · 观战码 ${game.watchCode}` : ''}
          。所有人准备后由房主开局。
        </p>
        <div className="xs-act-row">
          <button
            type="button"
            className={`xs-btn xs-btn-sm${isReady ? '' : ' xs-btn-primary'}`}
            disabled={busy}
            onClick={() => onAct({ action: 'ready', isReady: !isReady })}
          >
            {isReady ? '取消准备' : '准备'}
          </button>
          <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'start', isAddBot: true })}>
            <Play size={12} />
            带机器人开局
          </button>
          <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'exitRoom', exitType: 3 })}>
            退出房间
          </button>
        </div>
      </>
    );
  } else if (state === 15 || state === 20) {
    body = (
      <>
        <p className="xs-act-hint">
          确认皮肤（当前英雄：{curHero ? heroNames?.[String(curHero)] || `#${curHero}` : '未分配'}），
          然后上报加载进度 100% 即可进入棋盘。
        </p>
        <div className="xs-act-row">
          <button
            type="button"
            className="xs-btn xs-btn-sm xs-btn-primary"
            disabled={busy}
            onClick={() => {
              if (!curHero) { onToast('还没选英雄'); return; }
              onAct({ action: 'chooseSkin', heroId: curHero, affirmed: true });
            }}
          >
            确认皮肤
          </button>
          <button type="button" className="xs-btn xs-btn-sm" disabled={busy || state !== 20} onClick={() => onAct({ action: 'loadProgress', progress: 100 })}>
            上报加载 100%
          </button>
          <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'exitRoom', exitType: 3 })}>退出房间</button>
        </div>
      </>
    );
  } else if (state === 30) {
    const winer = game?.gameFinish?.winer;
    body = (
      <>
        <p className="xs-act-hint">
          对局结束{winer ? ` · 赢家 #${winer}` : ''}
          {game?.gameFinish?.t ? `（${game.gameFinish.t}）` : ''}。
        </p>
        <div className="xs-act-row">
          <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" disabled={busy} onClick={() => onAct({ action: 'exitRoom', exitType: 3 })}>
            退出房间
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <div className="xs-act-row">
        <span className="xs-act-hint">等待状态同步（state={state}）…</span>
        <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'syncRoom' })}>同步房间</button>
        <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={() => onAct({ action: 'exitRoom', exitType: 3 })}>退出房间</button>
      </div>
    );
  }

  return (
    <section className="xs-card">
      {head}
      {game?.lastError ? (
        <div className="xs-badge warn" style={{ marginBottom: 8 }}>
          上一次 {game.lastError.proto || '请求'} 被拒：err={game.lastError.err ?? game.lastError.code ?? '?'}
          {game.lastError.msg ? `（${game.lastError.msg}）` : ''}
        </div>
      ) : null}
      {body}
    </section>
  );
};
