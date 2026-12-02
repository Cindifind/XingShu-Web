import React from 'react';

/**
 * 回合操作区（React 版行动坞）。
 *
 * <p>和旧 Vue 版 ActionDock 的分工一致：
 *  · 快捷胶囊（应战 / 闪避 / 继续前进 / 上报点数 …）= 点一下就能推进回合的动作；
 *  · 大圆钮 = 当前这一步最该点的东西（打出 / 释放 / 出牌完毕 / 掷骰 / 点棋盘 / 等待）；
 *  · 上方两行 chip 显示「举起的牌」和「已选目标」，点一下就能取消。
 *
 * <p>不再有 AI option id：所有动作都是 act({action:...}) 直接发协议。
 */

export type QuickTone = 'main' | 'gold' | 'danger' | 'info' | 'ghost';

export interface QuickAction {
  key: string;
  label: string;
  /** 胶囊左侧的单字图标（战 / 避 / 闪 …） */
  icon: string;
  tone: QuickTone;
  /** hover 说明 */
  sub?: string;
  run: () => void;
}

export interface MainAction {
  label: string;
  sub: string;
  /** 圆钮下方的小字（手牌几张 / 战斗点数 …） */
  note: string;
  ready: boolean;
  run: () => void;
}

export interface TurnActionsProps {
  main: MainAction;
  quick: QuickAction[];
  note: string;
  busy: boolean;
  /** 举起的卡 / 技能名（空 = 没举牌） */
  heldLabel: string;
  targetUnitCount: number;
  targetUnitNames: string[];
  targetNodes: number[];
  onCancelHeld: () => void;
  onClearTargets: () => void;
}

export const TurnActions: React.FC<TurnActionsProps> = ({
  main,
  quick,
  note,
  busy,
  heldLabel,
  targetUnitCount,
  targetUnitNames,
  targetNodes,
  onCancelHeld,
  onClearTargets,
}) => {
  const hasTargets = targetUnitCount > 0 || targetNodes.length > 0;
  return (
    <div className="xs-turn-dock">
      {heldLabel ? (
        <div className="xs-turn-line">
          <span className="xs-turn-label">已举起</span>
          <span className="xs-turn-chip" title={heldLabel}>
            {heldLabel}
          </span>
          <button type="button" className="xs-turn-clear" title="取消选中（Esc）" onClick={onCancelHeld}>
            取消
          </button>
        </div>
      ) : null}

      {hasTargets ? (
        <div className="xs-turn-line">
          <span className="xs-turn-label">已选目标</span>
          {targetUnitCount > 0 ? (
            <span className="xs-turn-chip" title={targetUnitNames.join('、') || '单位'}>
              单位 {targetUnitCount}
              {targetUnitNames.length ? ` · ${targetUnitNames.join('、')}` : ''}
            </span>
          ) : null}
          {targetNodes.length > 0 ? (
            <span className="xs-turn-chip" title={targetNodes.map((n) => `#${n}`).join('、')}>
              地块 {targetNodes.length} · {targetNodes.map((n) => `#${n}`).join('、')}
            </span>
          ) : null}
          <button type="button" className="xs-turn-clear" onClick={onClearTargets}>
            清空
          </button>
        </div>
      ) : null}

      {note ? <p className="xs-turn-note">{note}</p> : null}

      {quick.length > 0 ? (
        <div className="xs-quick-row">
          {quick.map((b) => (
            <button
              key={b.key}
              type="button"
              className={`xs-quick-pill ${b.tone}`}
              title={b.sub || b.label}
              disabled={busy}
              onClick={b.run}
            >
              <span className="xs-quick-ico">{b.icon}</span>
              {b.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="xs-main-orb-row">
        <button
          type="button"
          className={`xs-main-orb ${main.ready ? 'ready' : ''}`}
          disabled={!main.ready || busy}
          title={main.note || main.label}
          onClick={main.run}
        >
          <span className="xs-main-sub">{main.sub}</span>
          <b className="xs-main-label">{main.label}</b>
          <span className="xs-main-note">{main.note}</span>
        </button>
      </div>
    </div>
  );
};
