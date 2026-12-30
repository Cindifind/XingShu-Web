import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, LocateFixed, X } from 'lucide-react';
import type { HeldCast, TargetCandidateChip } from './CardDock';
import { BuffStrip, BuffDetails, statuses } from './Buffs';
import { assetUrl } from '../shared/config';
import type {GameMonsterSnapshot,GameSnapshot} from '../shared/api';
import {pursuitTargets} from '../shared/abilities';
import {directionTimes} from '../shared/directionPreview';
import photos from '../shared/monsterPhotos.json';
import hud from '../shared/hudPhotos.json';
import board from '../shared/boardMotion.json';
import busts from '../shared/fightBust.json';
import '../styles/target-picker.css';

const poses: Record<string, {idle?: {file:string}}> = board;
const portraits: Record<string, string> = busts;
const fight = (name: string) => assetUrl('art/fight/' + name);

const monsters:Record<number,{photo:string;type:number}>=photos;
const portraitsByHero:Record<number,string>=hud;
function TargetPortrait({ id,profile }: { id?: number;profile?:boolean }) {
  const [broken, setBroken] = useState(0);
  const bust = portraits[id + '-0'] ?? portraits[id + '-1'];
  const pose = id && poses[id]?.idle?.file;
  const photo=profile && id && (monsters[id]?assetUrl('art/targets/'+monsters[id].photo):
    portraitsByHero[id] && assetUrl('art/hud/'+portraitsByHero[id]+'.webp'));
  const sources = [photo,bust && fight(bust), pose && assetUrl('art/motion/' + pose),
    id && id < 1000 && assetUrl('art/heroes/' + id + '.webp')].filter((src): src is string => !!src);
  if (!sources[broken]) return <LocateFixed size={48} aria-hidden="true" />;
  return <img alt="" src={sources[broken]}
    draggable={false} onError={() => setBroken(v => v + 1)} />;
}

type Props = {
  held: Pick<HeldCast,'label'|'summary'|'canRelease'|'reason'|'maxUnits'> & {kind:HeldCast['kind']|'pursuit'};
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

  const picked=candidates.find(c=>c.picked)?.unit;
  const decision=held.kind!=='card';
  const title=decision?'请选择目标':'选择目标';
  return <div className="tp-host" data-decision={decision} data-hidden={hidden}>
    <button className="tp-eye" type="button" aria-expanded={!hidden} onClick={() => setHidden(!hidden)}>
      <img src={assetUrl('art/targets/eye.webp')} alt="" />{hidden ? '显示目标' : '隐藏'}
    </button>
    {!hidden && <section className="tp-panel" role="dialog" aria-label={decision?held.label:'选择卡牌目标'}>
      <header><strong>{title}</strong><span>{held.label}</span>
        <b aria-live="polite">已选 {selected}{limit ? ' / ' + limit : ''}</b>
      </header>
      <div className="tp-rail">
        {arrows.left && <button type="button" className="tp-prev" aria-label="上一组目标" onClick={() => slide(-1)}><ChevronLeft/></button>}
        <div className="tp-list" ref={track} onScroll={measure}>
          {candidates.map(c => {
            const u = c.unit;
            const monster=decision && c.tone==='monster'?u as GameMonsterSnapshot:undefined;
            const rank=monster && (monsters[monster.heroId??0]?.type??monster.monsterType);
            const full = !c.picked && limit != null && limit > 1 && selected >= limit;
            const atk = u?.attack ?? (u && 'atk' in u ? u.atk : undefined);
            const def = u?.defense ?? (u && 'def' in u ? u.def : undefined);
            return <button type="button" className="tp-item" data-rank={rank} key={c.id} disabled={busy || full}
              aria-pressed={c.picked} onClick={() => onPick(c)} title={c.label + ' · ' + c.sub}>
              <span className="tp-face"><TargetPortrait key={u?.heroId} id={u?.heroId} profile={decision} />
                <span className="tp-hp"><i>♥</i>{u?.hp ?? '–'}<small>/{u?.maxHp ?? '–'}</small></span>
                {monster?<span className="tp-node">{rank===2?'首领':(rank===3?'精英 ':'')+(monster.monsterIndex?'#'+monster.monsterIndex:'')}</span>
                  :<span className="tp-node">#{u?.nodeId ?? '–'}</span>}
              </span>
              <strong>{c.label}</strong>
              <span className="tp-stats"><img src={fight('sword.webp')} alt="攻击"/>{atk ?? '–'}
                <img src={fight('shield.webp')} alt="防御"/>{def ?? '–'}</span>
              {monster?.canCounter && <span className="tp-counter">可反击</span>}
              {u && <BuffStrip unit={u} limit={4}/>}
              {c.picked && <span className="tp-check"><Check strokeWidth={4}/></span>}
            </button>;
          })}
          {decision && !candidates.length && <p>当前没有可选目标</p>}
        </div>
        {arrows.right && <button type="button" className="tp-next" aria-label="下一组目标" onClick={() => slide(1)}><ChevronRight/></button>}
      </div>
      <p>{!held.canRelease && held.reason ? held.reason : held.summary}</p>
      {decision && picked && statuses(picked).length>0 && <details className="tp-effects" key={picked.id}>
        <summary>查看目标状态</summary><BuffDetails unit={picked}/>
      </details>}
      <footer>
        <button type="button" disabled={busy} onClick={onCancel}><X/>取消</button>
        {selected > 0 && (limit !== 1 || selected > 1) && <button type="button" className="tp-reset" onClick={onClear} disabled={busy}>重选</button>}
        <button type="button" className="tp-ok" disabled={busy || !held.canRelease} onClick={onConfirm}><Check/>{decision?'确认':'确认出牌'}</button>
      </footer>
    </section>}
  </div>;
}

export type Pursuit={sn:number;monsters:boolean;busy:boolean;submit:(target:number)=>void};
export function PursuitPicker({game,me,action,focus}:{
  game:GameSnapshot;me:number;action:Pursuit;focus:(node?:number)=>void;
}){
  const [id,pick]=useState<number>();
  const [hidden,hide]=useState(false);
  const [line]=useState(()=>Math.floor(Math.random()*3));
  const {monsters,busy,submit}=action;
  const targets=pursuitTargets(game,me,monsters);
  const selected=targets.find(t=>t.id===id);
  const players=game.players.filter(p=>p.id!==me && !p.notSelect &&
    (p.teamId==null || p.teamId!==game.players.find(self=>self.id===me)?.teamId));
  const submitted=useRef(false);
  const latest=useRef(submit);
  latest.current=submit;
  const timeout=!monsters && ![5,6,10].includes(game.mode)?directionTimes[game.timePlan]:undefined;
  useEffect(()=>{
    if(!timeout)return;
    const timer=setTimeout(()=>{if(!submitted.current)latest.current(0)},timeout*1000);
    return ()=>clearTimeout(timer);
  },[timeout]);
  useEffect(()=>{
    focus(selected?.nodeId);
    return ()=>focus(undefined);
  },[focus,selected?.nodeId]);
  if(monsters){
    const candidates:TargetCandidateChip[]=targets.map(unit=>({
      id:unit.id,unit,kind:'unit',tone:'monster',picked:unit.id===id,
      label:('name' in unit && unit.name)||unit.heroName||'怪物',sub:'地块 #'+unit.nodeId,
    }));
    return <TargetPicker held={{kind:'pursuit',label:'突击门',maxUnits:1,canRelease:!!selected,
      summary:'选择一只怪物发起突击',reason:''}} candidates={candidates} busy={busy}
      onPick={c=>pick(c.picked?undefined:c.id)} onClear={()=>pick(undefined)} onCancel={()=>submit(0)}
      onConfirm={()=>{if(selected)submit(selected.id)}}/>;
  }
  return <div className="tp-host" data-decision="true" data-hidden={hidden}>
    <button className="tp-eye" type="button" aria-expanded={!hidden} onClick={()=>hide(!hidden)}>
      <img src={assetUrl('art/targets/eye.webp')} alt=""/>{hidden?'显示':'隐藏'}
    </button>
    {!hidden && <section className="tp-panel tp-cab" role="dialog" aria-label="请选择要追击的目标">
      <img className="tp-driver" src={assetUrl('art/targets/pursuit.webp')} alt=""/>
      <strong>{selected?'是要追上他吗？':['只要您开口，没有我追不上的车！','打人？为您服务！','请问客人您要追谁？'][line]}</strong>
      <div className="tp-passengers">
        {players.map(p=><button type="button" key={p.id} disabled={busy||!targets.some(t=>t.id===p.id)} aria-pressed={id===p.id} onClick={()=>pick(p.id)}>
          <TargetPortrait profile id={p.heroId}/><b>{p.nick||p.heroName||p.id}</b>
          <small>♥ {p.hp}/{p.maxHp}</small>
        </button>)}
        {!players.length&&<p>当前没有可追击的玩家</p>}
      </div>
      <footer><button type="button" disabled={busy} onClick={()=>{submitted.current=true;submit(0)}}>离开</button>
        <button type="button" disabled={!selected||busy} className="tp-ok" onClick={()=>{if(selected){submitted.current=true;submit(selected.id)}}}>追击</button></footer>
    </section>}
  </div>
}
