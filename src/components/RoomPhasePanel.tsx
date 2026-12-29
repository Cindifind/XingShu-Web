import React from 'react';
import { DoorOpen, Plus, Users } from 'lucide-react';

import type { GameSnapshot } from '../shared/api';
import { gateHref } from '../shared/links';

/**
 * 房间阶段面板（React 版）。
 *
 * <p>对局之外的所有「点一下就能往下走」的状态机都在这里：
 *  · 没有房间 → 回网关建房 / 加房（GatePage 已经有完整表单，这里只给入口）；
 *  · state=1 由独立的 RoomWait 处理；
 *  · state=10 由独立的 HeroPick 选人界面处理；
 *  · state=30 → 结算后退出房间。
 *
 * <p>所有这些动作都走 /api/act（网关自动补 info.sn），不依赖 AI 的 options。
 */
export interface RoomPhasePanelProps {
  game: GameSnapshot | null;
  sessionKey: string;
  busy: boolean;
  onAct: (body: Record<string, unknown>) => void;
}

export const RoomPhasePanel: React.FC<RoomPhasePanelProps> = ({
  game,
  sessionKey,
  busy,
  onAct,
}) => {
  const state = Number(game?.state || 0);
  const roomId = Number(game?.roomId || 0);
  const inMatch = state === 25;
  if (inMatch || state === 10) return null;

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
        <p className="xs-act-hint">进入房间大厅，创建房间或和朋友一起游戏。</p>
        <div className="xs-act-row">
          <button type="button" className="xs-btn xs-btn-sm xs-btn-primary" onClick={goCreate}>
            <DoorOpen size={12} />
            进入房间大厅
          </button>
        </div>
      </section>
    );
  }

  let body: React.ReactNode = null;
  if (state === 30) {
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
