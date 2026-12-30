import { createPortal } from 'react-dom';
import { PlayerInfo, seatColor } from './PursuitPlayerInfo';
import { useLayoutEffect, useEffect, useRef, useState } from 'react';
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

const targetArt=(id:string)=>assetUrl('art/targets/'+id+'.webp');

// Both FairyGUI windows use a 1920 × 1080 design surface. Mount beside the
// dock so its stacking context and pointer rules don't depend on the trigger.
function PursuitLayer({cab=false,children}:{cab?:boolean;children:React.ReactNode}) {
  const [anchor,setAnchor]=useState<HTMLSpanElement|null>(null);
  const [hidden,setHidden]=useState(false);
  const arena=anchor?.closest('.arena') ?? anchor?.parentElement;
  const frame=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const el=frame.current;
    if(!el || !arena)return;
    const resize=()=>{
      const scale=Math.min(arena.clientWidth/1920,arena.clientHeight/1080);
      el.style.transform='translate(-50%,-50%) scale('+scale+')';
    };
    resize();
    const observer=new ResizeObserver(resize);
    observer.observe(arena);
    return ()=>observer.disconnect();
  },[arena]);
  return <><span hidden ref={setAnchor}/>{arena && createPortal(
    <div className="pursuit-layer" data-cab={cab} data-hidden={hidden}>
      <div className="pursuit-stage" ref={frame}>
        <div hidden={hidden}>{children}</div>
        <button className="tp-eye" type="button" aria-expanded={!hidden} aria-label={hidden?'显示目标':'隐藏'}
          onClick={()=>setHidden(!hidden)}><img src={targetArt(hidden?'show':'hide')} alt=""/></button>
      </div>
    </div>,arena)}</>;
}

export function TargetPicker({held, candidates, busy, onPick, onClear, onCancel, onConfirm}: Props) {
  const [hidden, setHidden] = useState(false);
  const [row,track] = useState<HTMLDivElement|null>(null);
  const [arrows, setArrows] = useState({left:false, right:false});
  const selected = candidates.filter(c => c.picked).length;
  const limit = held.maxUnits && held.maxUnits > 0 ? held.maxUnits : undefined;
  const measure = () => {
    if (row) setArrows({ left: row.scrollLeft > 1, right: row.scrollLeft + row.clientWidth < row.scrollWidth - 1 });
  };
  useEffect(() => {
    if (!row) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [row, candidates.length]);
  function slide(direction: number) {
    if (row) row.scrollBy({left: direction * row.clientWidth * .85});
  }

  const picked=candidates.find(c=>c.picked)?.unit;
  if(held.kind!=='card')return <PursuitLayer>
    <section className="pursuit-dialog" role="dialog" aria-label={held.label}>
      <div className="pursuit-back"/>
      <h2>请选择目标</h2>
      <div className="pursuit-list" ref={track} onScroll={measure}>
        {candidates.map(c=>{
          const u=c.unit;
          const monster=c.tone==='monster'?u as GameMonsterSnapshot:undefined;
          const rank=monsters[monster?.heroId??0]?.type??monster?.monsterType;
          const atk=u?.attack??(u && 'atk' in u?u.atk:undefined);
          const def=u?.defense??(u && 'def' in u?u.def:undefined);
          return <button type="button" className="tp-item" key={c.id} aria-pressed={!!c.picked}
            disabled={busy || (!c.picked && !!limit && limit>1 && selected>=limit)}
            onClick={()=>onPick(c)} title={[c.label,c.sub].filter(Boolean).join(' · ')}>
            <span className="pursuit-photo"><TargetPortrait key={u?.heroId} id={u?.heroId} profile/></span>
            {(rank===2||rank===3) && <img className="pursuit-rank" src={targetArt(rank===2?'boss':'elite')} alt={rank===2?'首领':'精英'}/>}
            <strong>{c.label}</strong>
            {rank!==2 && !!monster?.monsterIndex && <i>{monster.monsterIndex}</i>}
            <span className="pursuit-attrs">
              <img src={targetArt('attack')} alt="攻击"/>{atk??'–'}
              <img src={targetArt('defend')} alt="防御"/>{def??'–'}
              {monster?.canCounter && <img className="pursuit-counter" src={targetArt('counter')} alt="可反击"/>}
            </span>
            <span className="pursuit-life">{u?.hp??'–'}<small>/{u?.maxHp??'–'}</small></span>
            {u && <BuffStrip unit={u} limit={8}/>}
          </button>;
        })}
        {!candidates.length && <p>当前没有可选目标</p>}
      </div>
      {arrows.left && <button type="button" className="tp-prev" aria-label="上一组目标" onClick={()=>slide(-1)}>◀◀</button>}
      {arrows.right && <button type="button" className="tp-next" aria-label="下一组目标" onClick={()=>slide(1)}>▶▶</button>}
      <footer>
        <button type="button" disabled={busy} onClick={onCancel}>取消</button>
        <button type="button" className="tp-ok" disabled={busy || !held.canRelease} onClick={onConfirm}>确认</button>
      </footer>
      {picked && statuses(picked).length>0 && <details className="tp-effects" key={picked.id}>
        <summary>查看目标状态</summary><BuffDetails unit={picked}/>
      </details>}
      {!held.canRelease && picked && held.reason && <p className="pursuit-reason">{held.reason}</p>}
    </section>
  </PursuitLayer>;
  return <div className="tp-host" data-hidden={hidden}>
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

export type Pursuit={sn:number;monsters:boolean;busy:boolean;submit:(target:number)=>void};
export function PursuitPicker({game,me,action,focus}:{
  game:GameSnapshot;me:number;action:Pursuit;focus:(node?:number)=>void;
}){
  const [id,pick]=useState<number>();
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
  return <PursuitLayer cab>
    <section className="pursuit-dialog tp-cab" role="dialog" aria-label="请选择要追击的目标">
      <img className="tp-driver" src={targetArt('driver')} alt=""/>
      <div className="cab-bubble"><strong>{selected?'是要追上他吗？':['只要您开口，没有我\n追不上的车。','DD打人，为您服务。','请问客人您要追谁？'][line]}</strong></div>
      <footer>
        <button type="button" disabled={busy} onClick={()=>{submitted.current=true;submit(0)}}>离开</button>
        <button type="button" disabled={!selected||busy} className="tp-ok" onClick={()=>{if(selected){submitted.current=true;submit(selected.id)}}}>
          <img src={targetArt('car')} alt=""/><span>开车！</span>
        </button>
      </footer>
      <strong>请选择要追击的目标</strong>
      <div className="tp-passengers">
        {players.map(p=>{
          const seat=p.slot??game.players.indexOf(p);
          return <button type="button" className="arena-person" style={seatColor(seat)} key={p.id}
            disabled={busy||!targets.some(t=>t.id===p.id)} aria-pressed={id===p.id} onClick={()=>pick(p.id)}>
            <PlayerInfo p={p} seat={seat} name={p.nick||p.heroName||String(p.id)}/>
          </button>;
        })}
        {!players.length&&<p>当前没有可追击的玩家</p>}
      </div>
    </section>
  </PursuitLayer>;
}
