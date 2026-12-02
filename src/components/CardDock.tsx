import React from 'react';
import { Layers, Swords, Zap } from 'lucide-react';

/**
 * 手牌 / 技能区（React 版）。
 *
 * <p>数据全部来自对局快照，不再读 AI 的 options：
 *  · 手牌 = game.players[self].cards；
 *  · 技能 = /api/heroes 的技能表（PVE / PVP 两套 id）；
 *  · 能不能出 = /api/abilities 的释放条件 + 服务端下发的用牌窗口。
 *
 * <p>交互对齐客户端：点卡只是「举起」，再去棋盘点单位 / 地块选目标，
 * 最后按主圆钮「打出 / 释放」才真正发 UseEffectCardC2S。
 */

/** 一张可出手牌（可出性已在上层算好，这里只负责画） */
export interface DockCard {
  uid: number;
  name: string;
  cost: number;
  description: string;
  /** 卡表里的类型：1=攻击 2=防御 3=效果，0=未知 */
  cardType: number;
  temp: boolean;
  playable: boolean;
  /** 不可出的原因（hover 提示） */
  reason: string;
  /** 需要选目标：卡面右上角标「选目标」 */
  needsTarget: boolean;
}

/** 一个技能球 */
export interface DockSkill {
  sid: number;
  name: string;
  /** CD 上限：0 = 被动，不能主动释放 */
  max: number;
  left: number;
  /** 是不是英雄的主动技能（高亮描边） */
  active: boolean;
  usable: boolean;
  why: string;
}

/** 当前举着的卡 / 技能 */
export interface HeldCast {
  kind: 'card' | 'skill';
  /** 卡的 uniqueId / 技能的 skillId：用来判断「这一张是不是举着」 */
  ref: number;
  label: string;
  summary: string;
  canRelease: boolean;
  reason: string;
  targetNames: string[];
  targetNodes: number[];
}

export interface CardDockProps {
  cards: DockCard[];
  skills: DockSkill[];
  held: HeldCast | null;
  /** 用牌窗口（UseEffectCardC2S 且 cardId=0） */
  castOpen: boolean;
  /** 服务端本回合禁放技能 */
  noSkill: boolean;
  /** 战斗出牌窗口（BattleUseCardC2S 且我是交战方） */
  battle: boolean;
  battleHint: string;
  battlePointLeft: number | null;
  battlePointLimit: number | null;
  handLimit: number;
  busy: boolean;
  onPickCard: (uid: number) => void;
  onPickSkill: (sid: number) => void;
  onRelease: () => void;
  onCancelHeld: () => void;
  onClearTargets: () => void;
  /** 结束用牌（UseEffectCardC2S{cardId:0}） */
  onSkip: () => void;
  /** 出牌完毕（BattleUseCardC2S{cardUid:0}） */
  onFinishBattle: () => void;
}

function cardTypeLabel(cardType: number): string {
  switch (cardType) {
    case 1:
      return '攻击';
    case 2:
      return '防御';
    case 3:
      return '效果';
    default:
      return '';
  }
}

export const CardDock: React.FC<CardDockProps> = ({
  cards,
  skills,
  held,
  castOpen,
  noSkill,
  battle,
  battleHint,
  battlePointLeft,
  battlePointLimit,
  handLimit,
  busy,
  onPickCard,
  onPickSkill,
  onRelease,
  onCancelHeld,
  onClearTargets,
  onSkip,
  onFinishBattle,
}) => {
  const playableCount = cards.filter((c) => c.playable).length;
  const usableSkills = skills.filter((s) => s.usable).length;

  const headNote = battle
    ? `战斗出牌${battlePointLeft != null && battlePointLimit != null ? ` · 剩 ${battlePointLeft}/${battlePointLimit} 点` : ''}`
    : castOpen
      ? `手牌 ${cards.length} 张${handLimit > 0 ? `/${handLimit}` : ''} · ${playableCount > 0 ? `可出 ${playableCount} 张` : '当前没有能出的牌'}`
      : `手牌 ${cards.length} 张${handLimit > 0 ? `/${handLimit}` : ''} · 等待用牌窗口`;

  return (
    <div className="xs-card-dock">
      <div className="xs-card-dock-head">
        <span className="xs-section-label">
          {battle ? <Swords size={12} /> : <Layers size={12} />}
          {battle ? '战斗出牌' : '手牌与技能'}
        </span>
        <span className="xs-subtext">{headNote}</span>
      </div>

      {(cards.length > 0 || skills.length > 0) && (
        <div className="xs-card-dock-row">
          {cards.length > 0 && (
            <div className="xs-hand-cards">
              {cards.map((card) => {
                const selected = held?.kind === 'card' && held.ref === card.uid;
                const classes = [
                  'xs-play-card',
                  card.playable ? 'playable' : 'locked',
                  selected ? 'armed' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                const tag = cardTypeLabel(card.cardType);
                return (
                  <button
                    key={card.uid || `${card.name}-${card.cost}`}
                    type="button"
                    className={classes}
                    disabled={!card.playable || busy}
                    title={[
                      `${card.name}（费 ${card.cost}${tag ? ` · ${tag}` : ''}）`,
                      card.description,
                      card.playable ? '点一下举起，再在棋盘上选目标' : card.reason,
                    ]
                      .filter(Boolean)
                      .join('\n')}
                    onClick={() => onPickCard(card.uid)}
                  >
                    <span className="xs-play-card-cost">{card.cost}</span>
                    <span className="xs-play-card-name">{card.name}</span>
                    <span className="xs-play-card-desc">
                      {card.description || (card.temp ? '临时牌' : tag)}
                    </span>
                    {card.needsTarget ? <span className="xs-play-card-tag">选目标</span> : null}
                  </button>
                );
              })}
            </div>
          )}

          {skills.length > 0 && (
            <div className="xs-skill-orbs">
              {skills.map((skill) => {
                const selected = held?.kind === 'skill' && held.ref === skill.sid;
                const classes = [
                  'xs-skill-orb',
                  skill.usable ? 'playable' : '',
                  selected ? 'armed' : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                const cd = skill.max > 0 ? (skill.left > 0 ? `CD ${skill.left}/${skill.max}` : `CD 就绪/${skill.max}`) : '被动';
                return (
                  <button
                    key={skill.sid}
                    type="button"
                    className={classes}
                    disabled={!skill.usable || busy}
                    style={skill.active ? { borderColor: 'var(--xs-3)' } : undefined}
                    title={[`${skill.name} · ${cd}`, skill.why].filter(Boolean).join('\n')}
                    onClick={() => onPickSkill(skill.sid)}
                  >
                    <Zap size={16} />
                    <span className="xs-skill-orb-name">{skill.name}</span>
                    <span className="xs-subtext" style={{ fontSize: 10 }}>
                      {cd}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!castOpen && !battle && (
        <div className="xs-subtext">
          {skills.length > 0 && usableSkills === 0 && noSkill
            ? '服务端下发 notUseSkill=true：本回合禁放技能，仍可出手牌'
            : '现在不是用牌窗口：等你掷骰 / 移动后服务端会下发 UseEffectCardC2S'}
        </div>
      )}

      {held && (
        <div className="xs-armed-bar">
          <strong>{held.label}</strong>
          <span className="xs-subtext">{held.summary}</span>

          {held.targetNames.length > 0 || held.targetNodes.length > 0 ? (
            <div className="xs-armed-targets">
              {held.targetNames.map((name, i) => (
                <span key={`u-${i}-${name}`} className="xs-armed-target">
                  {name}
                </span>
              ))}
              {held.targetNodes.map((node) => (
                <span key={`n-${node}`} className="xs-armed-target">
                  #{node}
                </span>
              ))}
            </div>
          ) : (
            <span className="xs-subtext">还没有选目标：点棋盘上青色圈的单位 / 地块</span>
          )}

          <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
            <button
              type="button"
              className="xs-btn xs-btn-sm xs-btn-primary"
              disabled={!held.canRelease || busy}
              title={held.canRelease ? '发送 UseEffectCardC2S' : held.reason}
              onClick={onRelease}
            >
              {held.kind === 'skill' ? '释放' : '打出'}
            </button>
            <button
              type="button"
              className="xs-btn xs-btn-sm"
              disabled={busy}
              onClick={held.targetNames.length || held.targetNodes.length ? onClearTargets : onCancelHeld}
            >
              {held.targetNames.length || held.targetNodes.length ? '清空目标' : '放下'}
            </button>
          </div>
        </div>
      )}

      {castOpen && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="xs-btn xs-btn-sm"
            disabled={busy}
            title="发 UseEffectCardC2S{cardId:0}：本回合不再用牌"
            onClick={onSkip}
          >
            结束用牌
          </button>
          {noSkill ? <span className="xs-subtext">本回合禁放技能</span> : null}
        </div>
      )}

      {battle && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="xs-btn xs-btn-sm xs-btn-primary"
            disabled={busy}
            title="发 BattleUseCardC2S{cardUid:0}：本场战斗不再出牌"
            onClick={onFinishBattle}
          >
            出牌完毕
          </button>
          <span className="xs-subtext">{battleHint}</span>
        </div>
      )}
    </div>
  );
};
