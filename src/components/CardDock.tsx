import React, { useState } from 'react';
import { Check, Crosshair, Layers, Sparkles, Swords, X, Zap } from 'lucide-react';
import { assetUrl } from '../shared/config';
import type { MainAction, QuickAction } from './TurnActions';

/** 一张可出手牌（可出性已在上层算好，这里只负责渲染与交互） */
export interface DockCard {
  uid: number;
  cardId: number;
  name: string;
  cost: number;
  description: string;
  /** 卡表里的类型：1=攻击 2=防御 3=效果，0=未知 */
  cardType: number;
  temp: boolean;
  playable: boolean;
  /** 不可出的原因（hover 提示） */
  reason: string;
  /** 需要选目标：卡面角标提示 */
  needsTarget: boolean;
}

/** 一个技能（主动或被动） */
export interface DockSkill {
  sid: number;
  name: string;
  description?: string;
  /** CD 上限：0 = 被动，不能主动释放 */
  max: number;
  left: number;
  /** 是不是英雄的主动技能（高亮描边） */
  active: boolean;
  usable: boolean;
  why: string;
}

/** 快捷目标选项（单位或地块），与棋盘点击 1:1 同步 */
export interface TargetCandidateChip {
  kind: 'unit' | 'node';
  id: number;
  label: string;
  sub?: string;
  picked: boolean;
  tone?: 'player' | 'self' | 'monster' | 'node';
}

/** 当前举着的卡 / 技能 */
export interface HeldCast {
  kind: 'card' | 'skill';
  ref: number;
  label: string;
  summary: string;
  canRelease: boolean;
  reason: string;
  targetNames: string[];
  targetNodes: number[];
  /** 是否为单目标（min=1, max=1），用于「一键直出」 */
  singleTarget?: boolean;
}

export interface CardDockProps {
  cards: DockCard[];
  skills: DockSkill[];
  held: HeldCast | null;
  targetCandidates: TargetCandidateChip[];
  quickCast: boolean;
  onToggleQuickCast: () => void;
  onPickTargetCandidate: (cand: TargetCandidateChip) => void;
  /** 主阶段行动与快捷辅助按钮（整合进宽屏操作坞右端，告别重复卡片与滚动找按钮） */
  mainAction?: MainAction | null;
  quickActions?: QuickAction[];
  phaseNote?: string;
  /** 用牌窗口（UseEffectCardC2S 且 cardId=0） */
  castOpen: boolean;
  noSkill: boolean;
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
  onSkip: () => void;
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
  targetCandidates,
  quickCast,
  onToggleQuickCast,
  onPickTargetCandidate,
  mainAction,
  quickActions = [],
  phaseNote,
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
  const [failedArt, setFailedArt] = useState<Record<number, boolean>>({});
  const [hoveredDesc, setHoveredDesc] = useState<{ title: string; desc: string } | null>(null);

  const activeSkills = skills.filter((s) => s.max > 0 || s.active);
  const passiveSkills = skills.filter((s) => s.max === 0 && !s.active);
  const playableCount = cards.filter((c) => c.playable).length;
  const usableSkills = activeSkills.filter((s) => s.usable).length;

  const headNote = battle
    ? `战斗出牌${battlePointLeft != null && battlePointLimit != null ? ` · 剩 ${battlePointLeft}/${battlePointLimit} 点` : ''}`
    : castOpen
      ? `手牌 ${cards.length}${handLimit > 0 ? `/${handLimit}` : ''} · ${playableCount > 0 ? `可出 ${playableCount} 张` : '暂无可出牌'}`
      : `手牌 ${cards.length}${handLimit > 0 ? `/${handLimit}` : ''} · ${phaseNote || '等待出牌窗口'}`;

  return (
    <div className="xs-dock-wide">
      {/* 顶栏：手牌计数 + 被动技能紧凑徽章 + 一键直出开关 */}
      <div className="xs-dock-topbar">
        <div className="xs-dock-title-group">
          <span className="xs-dock-heading">
            {battle ? <Swords size={14} /> : <Layers size={14} />}
            {battle ? '战斗出牌' : '手牌与行动坞'}
          </span>
          <span className="xs-badge neutral">{headNote}</span>
          {passiveSkills.length > 0 && (
            <div className="xs-passive-strip" aria-label="被动技能">
              {passiveSkills.map((ps) => (
                <span
                  key={ps.sid}
                  className="xs-passive-pill"
                  title={[`${ps.name}（被动）`, ps.description || ps.why].filter(Boolean).join('\n')}
                  onMouseEnter={() =>
                    setHoveredDesc({ title: `${ps.name}（被动）`, desc: ps.description || ps.why || '角色被动效果' })
                  }
                  onMouseLeave={() => setHoveredDesc(null)}
                >
                  {ps.name}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="xs-dock-controls">
          <button
            type="button"
            className={`xs-toggle-chip ${quickCast ? 'on' : ''}`}
            onClick={onToggleQuickCast}
            title="开启后：单目标手牌/技能选定目标瞬间自动打出，省去再点「打出」"
          >
            <Sparkles size={12} />
            <span>单目标一键直出：{quickCast ? '开' : '关'}</span>
          </button>
        </div>
      </div>

      {/* 举牌选目标 & 快捷目标栏（只要举牌就紧贴手牌上方弹出，零视线跳动） */}
      {held && (
        <div className="xs-target-banner">
          <div className="xs-target-banner-top">
            <div className="xs-target-title">
              <Crosshair size={14} />
              <strong>{held.label}</strong>
              <span className="xs-subtext">{held.summary}</span>
            </div>
            <div className="xs-target-actions">
              <button
                type="button"
                className="xs-btn xs-btn-sm xs-btn-primary"
                disabled={!held.canRelease || busy}
                title={held.canRelease ? '立即发出' : held.reason}
                onClick={onRelease}
              >
                <Check size={13} />
                {held.kind === 'skill' ? '释放技能' : '打出卡牌'}
              </button>
              {held.targetNames.length > 0 || held.targetNodes.length > 0 ? (
                <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={onClearTargets}>
                  重选目标
                </button>
              ) : null}
              <button type="button" className="xs-btn xs-btn-sm" disabled={busy} onClick={onCancelHeld}>
                <X size={13} />
                取消 (Esc)
              </button>
            </div>
          </div>

          {targetCandidates.length > 0 ? (
            <div className="xs-target-chips">
              <span className="xs-target-chips-label">
                {held.singleTarget && quickCast ? '点击即打出：' : '快捷点选（或点棋盘/右侧角色）：'}
              </span>
              {targetCandidates.map((cand) => (
                <button
                  key={`${cand.kind}-${cand.id}`}
                  type="button"
                  disabled={busy}
                  className={`xs-target-chip tone-${cand.tone || 'node'} ${cand.picked ? 'picked' : ''}`}
                  onClick={() => onPickTargetCandidate(cand)}
                >
                  {cand.picked ? <Check size={12} /> : null}
                  <span>{cand.label}</span>
                  {cand.sub ? <span className="xs-target-chip-sub">{cand.sub}</span> : null}
                </button>
              ))}
            </div>
          ) : held.targetNames.length > 0 || held.targetNodes.length > 0 ? (
            <div className="xs-target-chips">
              <span className="xs-target-chips-label">已选目标：</span>
              {held.targetNames.map((name, i) => (
                <span key={`u-${i}-${name}`} className="xs-target-chip picked">
                  {name}
                </span>
              ))}
              {held.targetNodes.map((node) => (
                <span key={`n-${node}`} className="xs-target-chip picked">
                  格 #{node}
                </span>
              ))}
            </div>
          ) : (
            <div className="xs-subtext">
              {held.canRelease
                ? '无需选目标：再点一次卡片或点击右侧「打出/释放」即可生效'
                : held.reason || '请在棋盘高亮区域选择目标'}
            </div>
          )}
        </div>
      )}

      {/* 快捷阶段行动胶囊（如移动方向、继续/停下、应战/放弃等，直接呈现在手牌上方） */}
      {!held && quickActions.length > 0 && (
        <div className="xs-quick-strip">
          {quickActions.map((q) => (
            <button
              key={q.key}
              type="button"
              disabled={busy}
              className={`xs-quick-btn tone-${q.tone || 'ghost'}`}
              title={q.sub}
              onClick={q.run}
            >
              <span className="xs-quick-icon">{q.icon}</span>
              <span>{q.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* 主操作区：左侧宽屏手牌 + 主动技能球 + 右侧固定主行动 CTA */}
      <div className="xs-dock-main">
        {/* 手牌排 */}
        <div className="xs-dock-cards">
          {cards.length === 0 ? (
            <div className="xs-dock-empty">
              {battle ? '当前没有匹配的战斗牌，可直接点右侧「出牌完毕」' : '当前手牌为空'}
            </div>
          ) : (
            cards.map((card) => {
              const selected = held?.kind === 'card' && held.ref === card.uid;
              const tag = cardTypeLabel(card.cardType);
              const showArt = card.cardId > 0 && !failedArt[card.cardId];
              const classes = [
                'xs-v2-card',
                card.playable ? 'playable' : 'locked',
                selected ? 'armed' : '',
                `type-${card.cardType || 0}`,
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <button
                  key={card.uid || `${card.cardId}-${card.name}-${card.cost}`}
                  type="button"
                  className={classes}
                  disabled={!card.playable || busy}
                  title={[
                    `${card.name}（费 ${card.cost}${tag ? ` · ${tag}` : ''}）`,
                    card.description,
                    card.playable
                      ? card.needsTarget
                        ? '点一下举起选目标'
                        : '点一下举起，再点一下直接打出'
                      : card.reason,
                  ]
                    .filter(Boolean)
                    .join('\n')}
                  onMouseEnter={() =>
                    setHoveredDesc({
                      title: `${card.name} · 费 ${card.cost}${tag ? ` · ${tag}` : ''}`,
                      desc: card.description || card.reason || '',
                    })
                  }
                  onMouseLeave={() => setHoveredDesc(null)}
                  onClick={() => onPickCard(card.uid)}
                >
                  <span className="xs-v2-cost">{card.cost}</span>
                  {card.needsTarget ? <span className="xs-v2-aim">选目标</span> : null}
                  {showArt ? (
                    <div className="xs-v2-art">
                      <img
                        src={assetUrl(`art/cards/${card.cardId}.webp`)}
                        alt={card.name}
                        loading="lazy"
                        onError={() =>
                          setFailedArt((prev) => (prev[card.cardId] ? prev : { ...prev, [card.cardId]: true }))
                        }
                      />
                    </div>
                  ) : (
                    <div className="xs-v2-art-fallback">{tag || '牌'}</div>
                  )}
                  <div className="xs-v2-card-foot">
                    <span className="xs-v2-name">{card.name}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* 主动技能球 + 主行动大按钮 */}
        <div className="xs-dock-right">
          {activeSkills.map((skill) => {
            const selected = held?.kind === 'skill' && held.ref === skill.sid;
            const cdText =
              skill.left > 0 ? `CD ${skill.left}/${skill.max}` : `就绪`;
            return (
              <button
                key={skill.sid}
                type="button"
                className={`xs-v2-skill ${skill.usable ? 'playable' : 'locked'} ${selected ? 'armed' : ''}`}
                disabled={!skill.usable || busy}
                title={[`${skill.name} · ${cdText}`, skill.description || skill.why].filter(Boolean).join('\n')}
                onMouseEnter={() =>
                  setHoveredDesc({
                    title: `主动技 · ${skill.name}（${cdText}）`,
                    desc: skill.description || skill.why || '',
                  })
                }
                onMouseLeave={() => setHoveredDesc(null)}
                onClick={() => onPickSkill(skill.sid)}
              >
                <Zap size={16} />
                <span className="xs-v2-skill-name">{skill.name}</span>
                <span className={`xs-v2-skill-cd ${skill.left === 0 && skill.usable ? 'ready' : ''}`}>
                  {cdText}
                </span>
              </button>
            );
          })}

          {/* 固定主行动大按钮 */}
          {mainAction ? (
            <button
              type="button"
              className={`xs-v2-cta ${mainAction.ready ? 'tone-main' : 'tone-ghost disabled'}`}
              disabled={!mainAction.ready || busy}
              title={mainAction.note || mainAction.sub || mainAction.label}
              onClick={mainAction.run}
            >
              <span className="xs-v2-cta-label">{mainAction.label}</span>
              {mainAction.sub ? <span className="xs-v2-cta-sub">{mainAction.sub}</span> : null}
            </button>
          ) : battle ? (
            <button
              type="button"
              className="xs-v2-cta tone-main"
              disabled={busy}
              onClick={onFinishBattle}
            >
              <span className="xs-v2-cta-label">出牌完毕</span>
              <span className="xs-v2-cta-sub">推进战斗</span>
            </button>
          ) : castOpen ? (
            <button
              type="button"
              className="xs-v2-cta tone-ghost"
              disabled={busy}
              onClick={onSkip}
            >
              <span className="xs-v2-cta-label">结束用牌</span>
              <span className="xs-v2-cta-sub">跳过进入移动</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* 底部单行详情预览条（悬浮卡牌/技能时显示完整效果文本，不撑高页面） */}
      <div className="xs-dock-footnote">
        {hoveredDesc ? (
          <span>
            <strong>{hoveredDesc.title}：</strong>
            {hoveredDesc.desc || '无额外说明'}
          </span>
        ) : battle ? (
          <span>{battleHint || '点击高亮的战斗牌直接打出，完成后点右侧「出牌完毕」'}</span>
        ) : !castOpen && activeSkills.length > 0 && usableSkills === 0 && noSkill ? (
          <span>本回合禁放技能（notUseSkill），仍可使用手牌</span>
        ) : (
          <span>
            {phaseNote ||
              (castOpen
                ? '悬浮卡牌看详情 · 点卡举起后可点快捷胶囊、棋盘高亮格或右侧角色卡选目标'
                : '等待当前回合阶段推进；快捷键 Space 执行主行动，Esc 取消选牌')}
          </span>
        )}
      </div>
    </div>
  );
};
