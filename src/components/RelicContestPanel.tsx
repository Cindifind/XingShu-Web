import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { GameSnapshot, ChipEntry } from '../shared/api';
import { assetUrl } from '../shared/config';
import { chipTone } from '../shared/chipQuality';
import tokens from '../shared/chipIcons.json';
import '../styles/relic-contest.css';

const chips: Record<string, ChipEntry & {icon: string | null}> = tokens;
const label = (id: number) => chips[id]?.name || '#' + id;

export function RelicContestPanel({game, busy, onAct}: {
  game: GameSnapshot;
  busy: boolean;
  onAct: (body: Record<string, unknown>) => void;
}) {
  const [closed, setClosed] = useState('');
  const [minimized, setMinimized] = useState('');
  const c = game.relicContend;
  const me = game.myPlayerId;
  const players = game.players || [];
  const nick = (id: number) => id === me ? '我' : players.find(p => p.id === id)?.nick || '玩家 ' + id;
  const progress = Math.max(game.clueNum || 0, Object.values(game.clues || {}).filter(row => row.state === 2).length);
  const waiting = players.find(p => p.id === me)?.relics?.includes(50097);
  const key = [c?.sn, c?.stage, c?.rolls?.length].join('-');
  if (!c?.stage || (c.stage === 3 && closed === key)) {
    return waiting ? <span className="rc-pill">未解的形态 · 线索 {Math.min(progress, 3)}/3</span> : null;
  }
  const result = c.stage === 3;
  const rolling = c.stage === 2;
  const mine = c.choices?.[me];
  const ids = c.relicIds?.length ? c.relicIds : [...new Set(Object.values(c.assign || {}))];
  const canChoose = c.stage === 1 && !mine?.locked && !!c.sn && game.pending?.some(
    a => a.name === 'RelicContendC2S' && a.sn === c.sn && a.playerId === me);
  const picks = Object.entries(c.choices || {});
  const send = (action: string, relicId: number) => onAct({action, relicId, expectedSn: c.sn});
  if (minimized === key) return <button className="rc-pill" onClick={() => setMinimized('')}>查看筹码竞争</button>;
  return createPortal(<div className="rc-shade">
    <section className="rc-panel" role="dialog" aria-modal="true" aria-label="筹码转变">
      <button className="rc-hide" onClick={() => result ? setClosed(key) : setMinimized(key)}>{result ? '关闭' : '收起'}</button>
      <small>异变图书馆　/　未解的形态</small>
      <h2>{result ? '筹码分配结果' : rolling ? '相同选择 · 掷骰比点' : '选择筹码的转变方向'}</h2>
      {!result && !rolling && <p>确认前可以改选。多人选中同一枚时，由服务器比点并分配剩余筹码。</p>}
      <div className="rc-grid">
        {ids.map(id => {
          const chip = chips[id];
          const owners = result ? Object.entries(c.assign || {}).filter(([,v]) => v === id).map(([pid]) => nick(+pid))
            : picks.filter(([,v]) => v.id === id).map(([pid,v]) => nick(+pid) + (v.locked ? ' ✓' : ''));
          return <button key={id} className={'rc-card ' + chipTone(Number(chip?.quality))}
            aria-pressed={(result ? c.assign?.[me] : mine?.id) === id} disabled={busy || !canChoose}
            onClick={() => send('contendSelect', id)}>
            <strong>{chip?.qualityName} · {label(id)}</strong>
            {chip?.icon && <img src={assetUrl('art/market/' + chip.icon + '.webp')} alt="" />}
            <span>{chip?.desc?.replace(/\[\/?(?:color|Astral)[^\]]*\]|<[^>]*>/gi, '')}</span>
            <b>{owners.join(' · ') || (result ? '未分配' : '暂无选择')}</b>
          </button>;
        })}
      </div>
      {rolling && !c.rolls?.length && <p>{picks.filter(([,v]) => v.point).map(([pid,v]) =>
        nick(+pid) + ' ' + v.point + ' 点').join(' / ')}</p>}
      {c.rolls?.map((r,i) => <p key={i}>{label(r.relicId)} · 第 {r.round || 1} 轮　
        {Object.entries(r.dicePoint || {}).map(([pid,n]) => nick(+pid) + ' ' + n + ' 点').join(' / ')}
        {'　'}{r.winner ? nick(r.winner) + ' 胜出' : '平点，等待加赛'}</p>)}
      {result && <p>{Object.entries(c.assign || {}).map(([pid,id]) => nick(+pid) + ' → ' + label(id)).join('　')}</p>}
      {result ? <button className="rc-confirm" onClick={() => setClosed(key)}>返回棋盘</button>
        : canChoose ? <button className="rc-confirm" disabled={busy || !mine?.id || !ids.includes(mine.id)}
          onClick={() => mine?.id && send('contendConfirm', mine.id)}>
          {mine?.id ? '确认选择 · ' + label(mine.id) : '请先选择筹码'}</button>
        : <p>{rolling ? '等待服务器分配筹码…' : mine?.locked ? '已确认，等待队友…' : '等待选择信息…'}</p>}
    </section>
  </div>, document.body);
}
