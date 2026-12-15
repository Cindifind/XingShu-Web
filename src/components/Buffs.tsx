import { useRef } from 'react';
import type { StatusSnapshot } from '../shared/api';
import { assetUrl } from '../shared/config';
import data from '../shared/buffs.json';
import '../styles/buffs.css';

type Definition = { name: string; desc: string; icon?: string; requiresProgress?: boolean };
type Status = Definition & { id: number; count: number; rounds: number[] };
const catalog: Record<number, Definition> = data;
const layers = {
  cureNum: 10004, salaryNum: 10005, markNum: 10006,
  counterNum: 10008, modifyNum: 10009, energyNum: 10014,
} as const;

export function statuses(unit: StatusSnapshot) {
  const groups = new Map<number, Status>();
  for (const buff of Object.values(unit.buffs ?? {})) {
    const id = Number(buff.buffId);
    const def = catalog[id];
    const progress = Number(buff.progress ?? 0);
    if (!def || (def.requiresProgress && progress <= 0)) continue;
    const group = groups.get(id) ?? { ...def, id, count: 0, rounds: [] as number[] };
    group.count += Math.max(1, progress);
    if (buff.keepRound && buff.keepRound > 0) group.rounds.push(buff.keepRound);
    groups.set(id, group);
  }
  // Hero 单独同步的层数和 Buff 表可能指向同一效果。
  for (const field of Object.keys(layers) as (keyof typeof layers)[]) {
    const id = layers[field];
    const count = unit[field] ?? 0;
    if (count > 0) groups.set(id, { ...catalog[id], id, count, rounds: groups.get(id)?.rounds ?? [] });
  }
  return Array.from(groups.values());
}

export function buffLabel(s: Status) {
  const rounds = [...new Set(s.rounds)].sort((a,b) => a-b);
  return s.name + (s.count > 1 ? ' ×' + s.count : '') +
    (rounds.length ? ' · 剩 ' + rounds.join('/') + ' 回合' : '');
}

export function BuffIcon({ status }: { status: Status }) {
  return <span className="buff-icon" title={buffLabel(status) + '　' + status.desc} aria-label={buffLabel(status)}>
    {status.icon ? <img src={assetUrl('art/buffs/' + status.icon + '.webp')} alt="" draggable={false}/>
      : <strong>{status.name.slice(0, 2)}</strong>}
    {status.count > 1 && <b>{status.count}</b>}
  </span>;
}

export function BuffStrip({ unit, limit = 5 }: { unit: StatusSnapshot; limit?: number }) {
  const items = statuses(unit);
  if (!items.length) return null;
  const visible = items.length > limit ? limit - 1 : limit;
  return <span className="buff-strip">
    {items.slice(0,visible).map(s => <BuffIcon key={s.id} status={s} />)}
    {items.length > limit && <span className="buff-more">+{items.length-visible}</span>}
  </span>;
}

export function BuffDetails({ unit }: { unit: StatusSnapshot }) {
  const items = statuses(unit);
  if (!items.length) return null;
  return <div className="buff-list">
    {items.map(s => <div key={s.id}>
      <BuffIcon status={s} />
      <div><strong>{buffLabel(s)}</strong><p>{s.desc}</p></div>
    </div>)}
  </div>;
}

export function FightBuffs({ unit }: { unit: StatusSnapshot }) {
  const dialog = useRef<HTMLDialogElement>(null);
  if (!statuses(unit).length) return null;
  return <div className="fight-buffs">
    <button type="button" aria-label="查看战斗状态" onClick={() => dialog.current?.showModal()}>
      <BuffStrip unit={unit} limit={6}/>
    </button>
    <dialog ref={dialog} className="arena-sheet" aria-label="战斗状态"
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div><header><strong>战斗状态</strong><button type="button" onClick={()=>dialog.current?.close()}>关闭</button></header>
        <BuffDetails unit={unit} />
      </div>
    </dialog>
  </div>;
}
