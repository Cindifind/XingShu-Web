import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, LocateFixed, X } from 'lucide-react';
import type { HeldCast, TargetCandidateChip } from './CardDock';
import { BuffStrip } from './Buffs';
import { assetUrl } from '../shared/config';
import board from '../shared/boardMotion.json';
import busts from '../shared/fightBust.json';
import '../styles/target-picker.css';

const poses: Record<string, {idle?: {file:string}}> = board;
const portraits: Record<string, string> = busts;
const fight = (name: string) => assetUrl('art/fight/' + name);

function TargetPortrait({ id }: { id?: number }) {
  const [broken, setBroken] = useState(0);
  const bust = portraits[id + '-0'] ?? portraits[id + '-1'];
  const pose = id && poses[id]?.idle?.file;
  const sources = [bust && fight(bust), pose && assetUrl('art/motion/' + pose),
    id && id < 1000 && assetUrl('art/heroes/' + id + '.webp')].filter((src): src is string => !!src);
  if (!sources[broken]) return <LocateFixed size={48} aria-hidden="true" />;
  return <img alt="" src={sources[broken]}
    draggable={false} onError={() => setBroken(v => v + 1)} />;
}

type Props = {
  held: HeldCast;
  candidates: TargetCandidateChip[];
  busy: boolean;
  onPick: (target: TargetCandidateChip) => void;
  onClear: () => void;
  onCancel: () => void;
  onConfirm: () => void;
};

export function TargetPicker({held, candidates, busy, onPick, onClear, onCancel, onConfirm}: Props) {
  const [hidden, setHidden] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const [arrows, setArrows] = useState({left:false, right:false});
  const selected = candidates.filter(c => c.picked).length;
  const limit = held.maxUnits && held.maxUnits > 0 ? held.maxUnits : undefined;
  const measure = () => {
    const row = track.current;
    if (row) setArrows({ left: row.scrollLeft > 1, right: row.scrollLeft + row.clientWidth < row.scrollWidth - 1 });
  };
  useEffect(() => {
    const row = track.current;
    if (!row) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [hidden, candidates.length]);
  function slide(direction: number) {
    const row = track.current;
    if (row) row.scrollBy({left: direction * row.clientWidth * .85});
  }

  return <div className="tp-host">
    <button className="tp-eye" type="button" aria-expanded={!hidden} onClick={() => setHidden(!hidden)}>
      <img src={assetUrl('art/targets/eye.webp')} alt="" />{hidden ? '显示目标' : '隐藏'}
    </button>
    {!hidden && <section className="tp-panel" role="dialog" aria-label="选择卡牌目标">
      <header><strong>选择目标</strong><span>{held.label}</span>
        <b aria-live="polite">已选 {selected}{limit ? ' / ' + limit : ''}</b>
      </header>
      <div className="tp-rail">
        {arrows.left && <button type="button" className="tp-prev" aria-label="上一组目标" onClick={() => slide(-1)}><ChevronLeft/></button>}
        <div className="tp-list" ref={track} onScroll={measure}>
          {candidates.map(c => {
            const u = c.unit;
            const full = !c.picked && limit != null && limit > 1 && selected >= limit;
            const atk = u?.attack ?? (u && 'atk' in u ? u.atk : undefined);
            const def = u?.defense ?? (u && 'def' in u ? u.def : undefined);
            return <button type="button" className="tp-item" key={c.id} disabled={busy || full}
              aria-pressed={c.picked} onClick={() => onPick(c)} title={c.label + ' · ' + c.sub}>
              <span className="tp-face"><TargetPortrait key={u?.heroId} id={u?.heroId} />
                <span className="tp-hp"><i>♥</i>{u?.hp ?? '–'}<small>/{u?.maxHp ?? '–'}</small></span>
                <span className="tp-node">#{u?.nodeId ?? '–'}</span>
              </span>
              <strong>{c.label}</strong>
              <span className="tp-stats"><img src={fight('sword.webp')} alt="攻击"/>{atk ?? '–'}
                <img src={fight('shield.webp')} alt="防御"/>{def ?? '–'}</span>
              {u && <BuffStrip unit={u} limit={4}/>}
              {c.picked && <span className="tp-check"><Check strokeWidth={4}/></span>}
            </button>;
          })}
        </div>
        {arrows.right && <button type="button" className="tp-next" aria-label="下一组目标" onClick={() => slide(1)}><ChevronRight/></button>}
      </div>
      <p>{!held.canRelease && held.reason ? held.reason : held.summary}</p>
      <footer>
        <button type="button" disabled={busy} onClick={onCancel}><X/>取消</button>
        {selected > 0 && (limit !== 1 || selected > 1) && <button type="button" className="tp-reset" onClick={onClear} disabled={busy}>重选</button>}
        <button type="button" className="tp-ok" disabled={busy || !held.canRelease} onClick={onConfirm}><Check/>确认出牌</button>
      </footer>
    </section>}
  </div>;
}
