import React, { useState } from 'react';
import { Check, Crosshair, X } from 'lucide-react';
import type { GamePlayerSnapshot, GameMonsterSnapshot } from '../shared/api';
import {remoteChallenge} from '../shared/abilities';
import { TargetPicker } from './TargetPicker';
import { CardMotion } from './ArenaEffects';
import { assetUrl } from '../shared/config';
import type { MainAction, QuickAction } from './TurnActions';

/** 一张可出手牌（可出性已在上层算好，这里只负责渲染与交互） */
export interface DockCard {
  selectedForSkill?: boolean;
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
  unit?: GamePlayerSnapshot | GameMonsterSnapshot;
  shadowUid?: string;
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
  maxUnits?: number;
}

export interface CardDockProps {
  cards: DockCard[];
  skills: DockSkill[];
  held: HeldCast | null;
  targetCandidates: TargetCandidateChip[];
  quickCast: boolean;
  onToggleQuickCast: () => void;
  onPickTargetCandidate: (cand: TargetCandidateChip, previewOnly?: boolean) => void;
  /** 主阶段行动与快捷辅助按钮（整合进宽屏操作坞右端，告别重复卡片与滚动找按钮） */
  mainAction: MainAction;
  preview: boolean;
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
  cardUses?: number;
  cardMax?: number;
  busy: boolean;
  onPickCard: (uid: number) => void;
  onPickSkill: (sid: number) => void;
  onRelease: () => void;
  onCancelHeld: () => void;
  onClearTargets: () => void;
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
  preview,
  quickActions = [],
  phaseNote,
  castOpen,
  noSkill,
  battle,
  battleHint,
  battlePointLeft,
  battlePointLimit,
  handLimit, cardUses, cardMax,
  busy,
  onPickCard,
  onPickSkill,
  onRelease,
  onCancelHeld,
  onClearTargets,
}) => {
  const [failedArt, setFailedArt] = useState<Record<number, boolean>>({});
  const [detailId, setDetailId] = useState<number | null>(null);
  const detail = cards.find(c => c.uid === detailId);
  const [expanded, setExpanded] = useState(false);
  React.useEffect(() => {
    if (!expanded) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [expanded]);
  const primary = skills.find(s => s.active);
  const points = battle && battlePointLeft != null ? ` · ${battlePointLeft}/${battlePointLimit} 点` : '';
  const hint = battle ? battleHint : phaseNote;
  const cooldown = battle ? 0 : Math.max(0, primary?.left ?? 0);
  const ready = !battle && !busy && castOpen && !noSkill && !cooldown && !!primary?.usable;
  const choosing = held?.kind === 'skill';
  const skillHint = primary ? [primary.name, primary.description, !ready && primary.why].filter(Boolean).join(' · ') : '当前没有主动技能';
  const move = mainAction.sub === 'GO GO GO' && !battle && mainAction.label !== '战斗掷骰';
  const hud = (name: string) => assetUrl('art/hud/' + name + '.webp');
  const count = battle ? '战斗 ' + cards.length + points
    : cardMax != null && cardUses != null ? '出牌 ' + cardUses + '/' + cardMax
    : '手牌 ' + cards.length + (handLimit ? '/' + handLimit : '');
  const spread = Math.min(1, 5 / Math.max(1, cards.length - 1));
  return (
    <div className="arena-dock">
      <div className="arena-options">
        <button type="button" className="arena-skill-toggle"
          disabled={!battle && !ready} aria-pressed={battle ? undefined : choosing}
          aria-expanded={battle ? expanded : undefined} data-ready={ready}
          title={battle ? '查看手牌' : skillHint}
          onClick={() => {
            if (battle) { setExpanded(!expanded); return; }
            setExpanded(false);
            if (choosing) onCancelHeld();
            else if (primary && ready) onPickSkill(primary.sid);
          }}>
          <img className="arena-skill-tip" src={hud('skill-tip')} alt=""/>
          <img className="arena-skill-hover" src={hud('skill-hover')} alt=""/>
          <span>{battle ? '查看手牌' : choosing ? '取消技能' : '发动技能'}</span>
          {!!cooldown && <b aria-label={`冷却 ${cooldown} 回合`}>{cooldown}</b>}
        </button>
        <button type="button" className="arena-count" aria-expanded={expanded}
          style={battle ? { backgroundImage: `url(${assetUrl('art/fight/cost.webp')})` } : undefined}
          title={battle ? '查看战斗手牌' : '查看技能和手牌'} onClick={() => setExpanded(!expanded)}>
          <strong>{battle && battlePointLeft != null ? `COST　${battlePointLeft}/${battlePointLimit}` : count}</strong>
        </button>
      </div>
      {expanded && (
        <div className="arena-inventory xs-card" style={{backgroundImage:`url(${assetUrl('art/player/paper.webp')})`}}>
          <div className="xs-card-header">
            <strong>{battle ? '战斗手牌' : '角色技能'}{preview && ' · 试玩'}</strong>
            <button className="xs-btn xs-btn-sm" type="button" onClick={() => setExpanded(false)} aria-label="收起"><X size={16} /></button>
          </div>
          {!preview && !battle && <button type="button" className="xs-toggle-chip" aria-pressed={quickCast} onClick={onToggleQuickCast}>
            单目标一键直出 · {quickCast ? '开' : '关'}
          </button>}
          {!battle && noSkill && <p>本回合无法使用技能</p>}
          {!battle && !primary && <p>当前没有主动技能</p>}
          {skills.map(s => (
            <button className="arena-inventory-row arena-skill-row" key={s.sid} disabled={preview || battle || !s.active || !ready || busy} type="button"
              onClick={() => { onPickSkill(s.sid); setExpanded(false); }}>
              <strong><em>{s.active ? '主动' : '被动'}</em>{s.name}
                <span>{!s.active ? '' : s.usable ? '可发动' : s.left ? '冷却 '+s.left : preview ? '冷却 '+s.max+' 回合' : '不可用'}</span>
              </strong>
              <small>{s.description || s.why}</small>
              {!preview && s.active && !s.usable && s.description && <small>{s.why}</small>}
            </button>
          ))}
          {!battle && <h4>手牌 ×{cards.length}</h4>}
          {cards.map(c => (
            <button type="button" className="arena-inventory-row" key={c.uid} disabled={!c.playable || busy}
              onClick={() => { onPickCard(c.uid); setExpanded(false); }}>
              <strong>{c.name} · {cardTypeLabel(c.cardType)} {c.cost} 点</strong>
              <small>{c.description}</small>
              {!c.playable && <small>{c.reason}</small>}
            </button>
          ))}
        </div>
      )}
      {/* 举牌选目标 & 快捷目标栏（只要举牌就紧贴手牌上方弹出，零视线跳动） */}
      {held && !battle && ((held.kind==='skill' && remoteChallenge(held.ref)) ||
        (held.kind==='card' && targetCandidates.length>0 && targetCandidates.every(c=>c.kind==='unit'))) ? (
        <TargetPicker key={held.ref} held={held} candidates={targetCandidates} busy={busy}
          onPick={candidate => onPickTargetCandidate(candidate, true)}
          onClear={onClearTargets} onCancel={onCancelHeld} onConfirm={onRelease} />
      ) : held && (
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
                {targetCandidates[0]?.shadowUid ? '选择传送影子' : held.singleTarget && quickCast ? '点击即打出：' : '选择目标（也可点棋盘或左侧角色）'}
              </span>
              {targetCandidates.map((cand) => (
                <button
                  key={cand.shadowUid ?? `${cand.kind}-${cand.id}`}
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

      <div className="arena-fan">
        {cards.map((card, i) => {
          const offset = (i - (cards.length - 1) / 2) * spread;
          const armed = !!card.selectedForSkill || (held?.kind === 'card' && held.ref === card.uid);
          const tag = cardTypeLabel(card.cardType) || '手牌';
          return (
            <button type="button" key={card.uid} disabled={busy}
              style={{ '--offset': offset, '--drop': offset ** 2 } as React.CSSProperties}
              className={`arena-card type-${card.cardType}${armed ? ' armed' : ''}${card.playable ? ' playable' : castOpen || battle ? ' unavailable' : ''}`}
              aria-label={card.name} aria-pressed={armed}
              onMouseEnter={() => setDetailId(card.uid)} onMouseLeave={() => setDetailId(null)}
              onFocus={() => setDetailId(card.uid)} onBlur={() => setDetailId(null)}
              onClick={() => {
                if (card.playable) { setDetailId(null); onPickCard(card.uid); }
                else setDetailId(card.uid);
              }}>
              {card.cardId > 0 && !failedArt[card.cardId] ?
                <img src={assetUrl(`art/cards/${card.cardId}.webp`)} alt="" draggable={false}
                  onError={() => setFailedArt(prev => ({ ...prev, [card.cardId]: true }))} /> :
                <span className="arena-blank">{tag}</span>}
              {(armed || detailId === card.uid) && <CardMotion id={card.cardId} />}
              <b aria-label={`费用 ${card.cost}`}>{card.cost}</b>
              <strong>{card.name}</strong>
              <small><span>{card.description || (card.needsTarget ? '选择目标' : tag)}</span></small>
            </button>
          );
        })}
      </div>
      {detail && !held ? (
        <div className="arena-card-info">
          <strong>{detail.name} · {cardTypeLabel(detail.cardType)} · {detail.cost} 点</strong>
          <span>{detail.description}</span>
          <span>{!detail.playable ? detail.reason : '点击选中，再次点击打出'}</span>
        </div>
      ) : !held && hint && (battle || castOpen || mainAction.label === '点棋盘') && !quickActions.length ?
        <div className="arena-card-info">{hint}</div> : null}
      <button type="button" className="arena-action" disabled={!mainAction.ready || busy}
        title={mainAction.note || mainAction.label} onClick={() => mainAction.run()}>
        <img className="arena-action-up" src={hud('move')} alt="" />
        <img className="arena-action-down" src={hud('move-down')} alt="" />
        {move && <img className="arena-action-die" src={hud('die')} alt=""/>}
        <b>{busy ? '处理中' : move ? '移动!' : mainAction.label}</b>
        <small>{battle && !held ? 'READY!' : mainAction.sub}</small>
      </button>
    </div>
  );
};
