import { StrideSprite } from './StrideSprite';
import { strideSet, moveSpeed, type Sheet } from '../shared/stride';
import client from '../shared/actorLayout.json';
import { ForestStage, FightMovies, StageObjects } from './FightLayers';
import { chainClip, useFightCamera } from '../shared/fightCamera';
import cameraData from '../shared/fightCamera.json';
import { motionLayout, fightLayout, attackDuration, fightTrack, applyHit } from '../shared/motionLayout';
import { skinFor, skinCard } from '../shared/wardrobe';
import { setBattle, playSound } from '../shared/audio';
import { FightBuffs } from './Buffs';
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameBattleRole, GameBattleSnapshot, GamePlayerSnapshot, GameMonsterSnapshot, PendingAction } from '../shared/api';
import { motionKey, ReducedMotion } from '../shared/arenaMotion';
import { assetUrl } from '../shared/config';
import {actorLayout as getActorLayout} from '../shared/motionLayout';
import {StagePlanes, AttackLayers, AttackParticles, scheduledEffect} from './FightLayers';
import sceneData from '../shared/fightScene.json';
import busts from '../shared/fightBust.json';
import motions from '../shared/fightMotion.json';
import timings from '../shared/fightTiming.json';
import board from '../shared/boardMotion.json';
import '../styles/fight.css';

const anim: Record<string, Record<string, string>> = motions;
const idle: Record<string, Partial<Record<'idle' | 'hit', {file: string;ms:number}>>> = board;
const art = (file: string) => assetUrl('art/fight/' + file);
const buttons = {
  '--pk-up': `url(${assetUrl('art/hud/move.webp')})`,
  '--pk-down': `url(${assetUrl('art/hud/move-down.webp')})`,
} as React.CSSProperties;
const steps = ['AskBattleC2S','BattleUseCardC2S','BattleThrowDiceC2S','BattleChoiceC2S'];
type Unit = GamePlayerSnapshot & {name?: string};
type Props = {
  players: GamePlayerSnapshot[];
  monsters: GameMonsterSnapshot[];
  myId: number;
  pending: PendingAction[];
  battle?: GameBattleSnapshot | null;
  busy: boolean;
  mode?: number;
  speedType?: number;
  pve?: boolean;
  act: (body: Record<string, unknown>) => void;
  demo?: boolean;
  close: () => void;
  onPlaybackEnd?: () => void;
  canSkip?: boolean;
  startingHp?: number;
};

// BattleShowDirector checks the victim after applying only the primary HP delta.
function resolveChain(role:GameBattleRole|undefined,players:Unit[],hp?:number){
  if(!role?.chainAttacker || (hp??Infinity)+(role.incHp??0)<=0)return;
  const actor=players.find(p=>p.id===Number(role.chainAttacker));
  if(!actor)return;
  const item=adorn(actor);
  const data=chainClip(actor.heroId,item);
  return data?.track.file && data.track.hits.length ? {...data,actor,item,file:data.track.file} : undefined;
}

function attackBranch(hero:number|undefined,point:number,attacker:Unit|undefined,defender:Unit|undefined,players:Unit[]){
  if(hero===302 && adorn(attacker)===100301004){
    const stacks=Object.values(attacker?.buffs??{}).reduce((n,b)=>
      n+((b.buffId===3020101 || b.buffId===3021101)?b.progress??0:0),0);
    if(stacks>=4)return 4;
  }
  if(hero===304 || hero===305){
    const partner=hero===304?303:306;
    return Number(defender?.heroId!==partner && players.some(p=>p.heroId===partner));
  }
  if(hero===307)return Number(Object.values(defender?.buffs??{}).some(b=>
    (b.buffId===3071202 || b.buffId===3071402) && (b.progress??0)>-1));
  if(hero===308)return Number(players.some(p=>p.heroId===307 && attacker?.teamId!=null && p.teamId===attacker.teamId));
  return point;
}

// Keep the same actors mounted through the last frame, even if the room clears battle.
export function useFightPresentation(battle: Props['battle'], pending: PendingAction[], roomId?: number, players: Unit[] = [], monsters: GameMonsterSnapshot[] = []) {
  const prompt = pending.some(a => steps.includes(a.name || ''));
  const active = !!(battle?.attacker && battle.defender && !battle.isEnd);
  const id = battle ? [roomId, battle.battleId ?? [battle.attacker?.playerId, battle.defender?.playerId].join('-')].join('/') : '';
  type Replay={roomId?:number;battle:GameBattleSnapshot;players:Unit[];monsters:GameMonsterSnapshot[];hp?:number};
  const last=useRef<{id:string;battle:GameBattleSnapshot;hp?:number} | null>(null);
  const [queue,setQueue]=useState<Replay[]>([]);
  const targetId=battle?.defender?.playerId;
  const targetHp=players.find(p=>p.id===targetId)?.hp ?? monsters.find(p=>p.id===targetId)?.hp;
  const previous=last.current;
  // Only replay a result for a battle we actually observed. Repeated SSE snapshots
  // and an old result still attached to the next prompt must not replay it again.
  const ending=!!battle?.isEnd && previous?.id===id && !!id;
  const final=ending ? {
    roomId,players,monsters,hp:previous.hp,
    battle:{...battle,uiChoice:battle.uiChoice??previous.battle.uiChoice,attacker:battle.attacker??previous.battle.attacker,
      defender:battle.defender??previous.battle.defender},
  } : undefined;
  useLayoutEffect(()=>{
    last.current=null;
    setQueue([]);
  },[roomId]);
  useLayoutEffect(()=>{
    if(active && battle){
      const hp=(last.current?.id===id?last.current.hp:undefined)??targetHp;
      last.current={id,battle,hp};
    }else if(final && last.current?.id===id){
      last.current=null;
      setQueue(q=>[...q,final]);
    }
  },[active,battle,id,targetHp,final]);
  const replay=(queue[0]?.roomId===roomId?queue[0]:undefined)??final;
  const complete=useCallback(()=>{
    setQueue(q=>q[0]===replay?q.slice(1):q);
  },[replay]);
  return {
    visible:!!replay || prompt || (active && !pending.length),
    battle:replay?.battle??battle,
    replay,complete,
  };
}

function adorn(unit?:Unit){
  return skinFor(unit?.heroId,unit?.useAdorn) ? unit?.useAdorn : unit?.standingPainting;
}
function attackFile(files?:Record<string,string>){
  return files?.attack ?? files?.['attack-normal'] ?? files?.['attack-lite'] ?? files?.['attack-hard'];
}

type Approach={sheet:Sheet;started:number;speed:number;once:boolean};
function Fighter({ approach, unit, role, attack, action, roll, used, impact, track, damageOverride }: {
  approach?:Approach;damageOverride?:number;track?: ReturnType<typeof fightTrack>;
  unit?: Unit; role?: GameBattleRole; attack: boolean; action: string; impact: boolean; roll?: number; used?: boolean;
}) {
  const reduced = useContext(ReducedMotion);
  const id = role?.heroId || unit?.heroId;
  const side = attack ? 'attack' : 'defense';
  const item=adorn(unit);
  const key = motionKey(id, item);
  const skin = skinFor(id,item);
  const files = skin?.fight ?? anim[key];
  const hp = unit?.hp ?? role?.hp;
  const [startHp,setStartHp] = useState(hp);
  useEffect(() => {
    if (startHp == null && hp != null) setStartHp(hp);
  }, [hp,startHp]);
  const lost = Math.max(0, (startHp ?? 0) - (hp ?? startHp ?? 0), -Number(role?.incHp || 0));
  const damage = impact ? damageOverride??lost : 0;
  const [showDamage,setShowDamage]=useState(false);
  useEffect(()=>{
    if(!damage){setShowDamage(false);return}
    const visible=track?.hits.find(h=>h.light.show);
    const delay=track && visible && !reduced ? visible.time-track.hits[0].time : 0;
    const timer=window.setTimeout(()=>setShowDamage(true),delay*1000);
    return ()=>clearTimeout(timer);
  },[damage,track,reduced]);
  const requested = damage ? 'hit' : action;
  const origin=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(attack || !track || !origin.current || reduced || !damage || hp===0)return;
    return applyHit(origin.current,track,damage);
  },[attack,track,reduced,damage,hp]);
  const [settled, setSettled] = useState<string>();
  const [loaded, setLoaded] = useState<string>();
  const reaction = settled===requested ? 'idle-'+side : requested;
  const striking = attack && reaction === 'attack';
  const fx = !reduced && striking && files
    ? ['effect','effect-line','attack-effect','attack-hard-vfx','move-effect'].filter(k => files[k] && !scheduledEffect(files[k]) && (!k.startsWith('attack-hard') || track?.file===files['attack-hard'])) : [];
  const name = unit?.nick || unit?.name || unit?.heroName || (attack ? '进攻方' : '防守方');
  const clip = reaction==='attack' ? track?.file ?? attackFile(files) : files?.[reaction];
  const fallback = (skin?.clips ?? idle[key])?.[reaction === 'hit' ? 'hit' : 'idle'];
  const standby = files?.['idle-' + side] || files?.['idle-' + (attack ? 'defense' : 'attack')];
  const portrait = skinCard(id,item) || id && assetUrl(id === 130 ? 'art/motion/' + key + '-still.webp' : 'art/heroes/' + id + '.webp');
  const candidates = reduced ? [portrait] : [clip && art(clip),
    reaction === 'hit' && fallback && assetUrl('art/motion/' + fallback.file),
    standby && art(standby), idle[key]?.idle && assetUrl('art/motion/' + idle[key]!.idle!.file), portrait];
  const [failed,setFailed] = useState<string[]>([]);
  const src = candidates.find((url): url is string => !!url && !failed.includes(url));
  const layout=motionLayout(src,id,item,side);
  useEffect(()=>{
    setSettled(undefined);
  },[requested,id,item]);
  useEffect(()=>{
    if(reduced || !src || src!==loaded || reaction.startsWith('idle-')) return;
    const ms=attackDuration(clip) || (reaction==='hit' && fallback?.ms);
    if(!ms) return;
    const timer=window.setTimeout(()=>setSettled(reaction),ms);
    return ()=>clearTimeout(timer);
  },[src,loaded,reduced,reaction,clip,fallback?.ms]);
  const value = attack ? role?.atk ?? unit?.attack ?? unit?.atk : role?.def ?? unit?.defense ?? unit?.def;
  const low = attack ? role?.minAtk : role?.minDef;
  const high = attack ? role?.maxAtk : role?.maxDef;
  return <section className={'fight-unit fight-' + side}>
    <div className="fight-name">{name}</div>
    <div className="fight-stat" style={{backgroundImage:'url('+art(side+'.webp')+')'}}>
      <img src={art(attack ? 'sword.webp' : action==='dodge' ? 'dodge.webp' : 'shield.webp')} alt={attack ? '攻击' : '防御'}/>
      <b>{low != null && high != null && low !== high ? Number(low)+'–'+Number(high) : value ?? high ?? '—'}</b>
    </div>
    <span className="fight-health" style={{backgroundImage:`url(${art('hp.webp')})`}}>
      <i>♥</i>{hp ?? '—'}<small>/{unit?.maxHp ?? role?.maxHp ?? '—'}</small>
    </span>
    {unit && <FightBuffs unit={unit} />}
    <div ref={origin} className="fight-actor" data-motion={reaction}>
      {approach && !failed.includes(approach.sheet.file) ?
        <StrideSprite {...approach} hero={id} item={item} mirror={client.flips.AttackActor} battle
          onError={()=>setFailed(prev=>[...prev,approach.sheet.file])}/> :
        src ? <img key={reaction} className={layout ? "frame-aligned" : undefined} style={layout} src={src} onLoad={()=>setLoaded(src)} alt="" draggable={false} onError={()=>setFailed(prev=>[...prev,src])}/> : <strong>?</strong>}
      {fx.map(k => <img className="fight-layer" key={k} src={art(files[k])} alt="" />)}
      {!reduced && striking && !clip && <i className="fight-arc" aria-hidden="true"/>}
      {impact && !reaction.startsWith('idle-') && (!attack || damage > 0) && <span className={'fight-response response-' + reaction} aria-hidden="true">
        {reaction === 'hit' ? '✦' : reaction === 'dodge' ? '闪避' : '防御'}
      </span>}
      {roll != null && roll > 0 && <b key={roll} className="fight-roll"
        style={{backgroundImage:`url(${art('point'+(unit?.slot ?? 4)+'.webp')})`}}>{roll}</b>}
      {damage > 0 && showDamage && <b className="fight-damage" style={{backgroundImage:`url(${art("burst.webp")})`}}>−{damage}</b>}
    </div>
    {used && <img className="fight-ready" alt="已出牌" src={art("ready.webp")} />}
  </section>;
}

const portraits: Record<string,string> = busts;

type SkinScene = {hero:number; bust:(string|null)[]; stage:string; music:number};
type Platform = {bg:string;floor?:string;decor?:string;front?:string;clips?:string[]};
const skins:Record<string,SkinScene> = sceneData.skins;
const platforms:Record<string,Platform> = sceneData.stages;
function visual(unit?:Unit) {
  if (!unit?.heroId) return;
  for (const item of [unit.useAdorn,unit.standingPainting]) {
    if (item && skins[item]?.hero===unit.heroId) return skins[item];
  }
  const base = skins[100000001 + unit.heroId * 1000];
  return base?.hero === unit.heroId ? base : undefined;
}

function Challenge({attacker, foe, observer, monster, pve, pursuit, counter, locked, disabled, choose}: {
  attacker?: Unit; observer:boolean; monster:boolean;
  foe?: Unit; pve?: boolean; pursuit: boolean; counter: boolean; locked: boolean;
  disabled: boolean; choose: (accept: boolean) => void;
}) {
  const [hidden, setHidden] = useState(false);
  const id = foe?.heroId;
  const variant = pve ? Number(!!foe?.maxHp && (foe.hp ?? 0) * 2 >= foe.maxHp) : Number((foe?.gold ?? 0) >= 20);
  const skin=visual(foe);
  const bust = skin?.bust[variant] ?? skin?.bust[0] ?? portraits[id+'-'+variant] ?? portraits[id+'-0'] ?? portraits[id+'-1'];
  const name = foe?.nick || foe?.name || foe?.heroName || '对手';
  const prompt = pursuit ? '发起追击' : '发起战斗';
  return <div className={'pk-window'+(hidden?' pk-hidden':'')}>
    <video hidden preload="auto" muted playsInline src={art('intro.webm')}/>
    {!hidden && <section className={'pk-scene'+(monster?' pk-monster':'')} data-slot={monster ? 4 : foe?.slot ?? 0}
      role="dialog" aria-label={prompt}>
      <img className="pk-bg" src={art('back.webp')} alt="" />
      {id && <img className="pk-bust" src={bust ? art(bust) : assetUrl('art/heroes/'+id+'.webp')} alt={name}/>}
      {[0,1,2,3,4,5].map(n=><img key={n} className={'pk-shout shout-'+n} alt="" src={art('shout'+n+'.webp')} />)}
      <h2><span>{attacker?.nick || attacker?.heroName || '我方'}　</span>{prompt}<small>{counter ? '对手可反击' : pursuit ? '追击机会' : '是否挑战对手？'}</small></h2>
      <div className="pk-target"><strong>{name}</strong>{monster && <><span>♥ {foe?.hp ?? '—'}/{foe?.maxHp ?? '—'}</span>
        <img src={art('sword.webp')} alt="攻击"/>{foe?.attack ?? foe?.atk ?? '—'}
        <img src={art('shield.webp')} alt="防御"/>{foe?.defense ?? foe?.def ?? '—'}</>}</div>
      {observer ? <strong className="pk-wait">等待发起方确认</strong> : <div className="fight-controls" style={buttons}>
        <button type="button" disabled={disabled || locked} onClick={()=>choose(false)}>{locked?'不可离开':'离开'}<small>LEAVE</small></button>
        <button type="button" disabled={disabled} onClick={()=>choose(true)}>{pursuit?'追击':'战斗'}<small>FIGHT!</small></button>
      </div>}
    </section>}
    <button className="pk-eye" type="button" aria-expanded={!hidden} onClick={()=>setHidden(!hidden)}>
      {hidden?'返回挑战':'查看棋盘'}
    </button>
  </div>;
}

// VFight contains FightReady at 200ms and ActiveAttackerAppear at 700ms.
// The overlay never blocks input. Slow decoders fall through to the live stage.
function FightIntro({done}:{done:()=>void}) {
  return <video className="fight-intro" src={art('intro.webm')} autoPlay muted playsInline
    onEnded={done} onError={done} aria-hidden="true"/>;
}

export function FightStage({players,monsters,myId,pending,battle,busy,act,demo,close,pve,mode:mapType,speedType,onPlaybackEnd,canSkip,startingHp}:Props) {
  const [step,setStep] = useState(0);
  const [dodge,setDodge] = useState(false);
  const [played,setPlayed] = useState(false);
  const request = pending.find(a => steps.includes(a.name || ''));
  const phase = demo ? steps[step] : request?.name;
  const ask = phase === steps[0];
  const data = request?.data ?? {};
  const me = players.find(p => p.id === myId);
  const observer = ask && !demo && (request?.isMine===false || !!request?.playerId && request.playerId!==myId);
  const initiator = observer ? players.find(p=>p.id===request?.playerId) : me;
  const opponent = Number(data.askPlayerId || (!battle?.isEnd && battle?.defender?.playerId));
  const resolve = (role?:GameBattleRole): Unit | undefined =>
    (role?.playerId ? players.find(p=>p.id===role.playerId) ?? monsters.find(p=>p.id===role.playerId) : undefined)
    ?? monsters.find(m=>m.heroId && m.heroId===role?.heroId)
    ?? players.find(p=>p.heroId && p.heroId===role?.heroId);
  const nearby = [...players, ...monsters].filter(m => m.id !== initiator?.id && m.nodeId != null &&
    m.nodeId === initiator?.nodeId && (m.hp ?? 1) > 0);
  const foe = demo ? players[1] : opponent && opponent !== initiator?.id
    ? players.find(p=>p.id===opponent) ?? monsters.find(m=>m.id===opponent)
    : nearby.length === 1 ? nearby[0] : undefined;
  const atk: Unit | undefined = ask || demo ? initiator : resolve(battle?.attacker);
  const def: Unit | undefined = ask || demo ? foe : resolve(battle?.defender);
  const reduced = useContext(ReducedMotion);
  const actorId=battle?.attacker?.heroId || atk?.heroId;
  const strides=strideSet(actorId,adorn(atk));
  const speed=moveSpeed(speedType);
  const approaching=!demo && !ask && !reduced && !!battle?.uiChoice;
  const [approach,setApproach]=useState<Approach>();
  const [completedIntro,setCompletedIntro]=useState<Sheet>();
  useLayoutEffect(()=>{
    setCompletedIntro(undefined);
    setApproach(undefined);
    if(!approaching || !strides)return;
    const intro=strides['move-start'],loop=strides.move;
    const started=performance.now();
    const run=()=>setApproach(loop?{sheet:loop,speed,started:performance.now(),once:false}:undefined);
    if(!intro){run();return}
    setApproach({sheet:intro,speed,started,once:true});
    const timer=window.setTimeout(()=>{setCompletedIntro(intro);run()},intro.meta[4]/speed);
    return ()=>clearTimeout(timer);
  },[approaching,strides,speed]);
  const result=demo ? step===4 : !phase && battle?.isEnd;
  const ended=result && !(approaching && strides?.['move-start'] && completedIntro!==strides['move-start']);
  const evade = demo ? dodge : battle?.uiChoice?.dodge ?? battle?.defender?.dodge;
  const cannotDodge = Boolean(data.dodgeNoAvailable || data.noDodge);
  const attackPoint = demo ? 5 : Number(battle?.attacker?.point || battle?.uiRolls?.[String(atk?.id)] || 0);
  const locked = mapType === 10 || (me?.activeSkillId === 30702 && Object.values(foe?.buffs ?? {}).some(b=>b.buffId===3071402));
  const cardReady = !demo && phase===steps[1] && !!myId &&
    [battle?.attacker,battle?.defender].some(role=>Number(role?.playerId)===myId);
  const label = ended ? '战斗结束' : phase===steps[1] ? (demo || cardReady ? '选择战斗卡牌' : '等待攻防信息')
    : phase===steps[2] ? '投掷战斗骰' : phase===steps[3] ? '选择防守策略'
    : battle?.uiChoice ? (evade ? '选择了闪避' : '选择了防御') : '等待对方行动';
  function choose(yes:boolean) {
    if (observer || busy || (ask && !yes && locked) || (phase===steps[3] && yes && cannotDodge)) return;
    if (demo) {
      if (ended || (ask && !yes)) return close();
      if (step===3) setDodge(yes);
      setStep(step+1);
    } else if (ask) act({action:'askBattle',isBattle:yes,expectedSn:request?.sn});
    else if (phase===steps[3]) act({action:'battleChoice',dodge:yes,expectedSn:request?.sn});
    else if (phase===steps[2]) act({action:'battleDice',expectedSn:request?.sn});
  }
  const skin = visual(atk);
  const stageKey=skin?.stage ?? 'FightBackGround';
  const stage=platforms[stageKey] ?? platforms.FightBackGround;
  const music=skin && sceneData.music.includes(skin.music) ? skin.music : 107;
  const [arrived,setArrived]=useState(false);
  const [revealed,setRevealed]=useState(false);
  const [finished,setFinished]=useState(false);
  const [skipIntro] = useState(()=>!ask && !demo && (!!battle?.isEnd || !!battle?.attacker?.point || !!battle?.uiChoice));
  const instant = reduced || skipIntro || !!ended || finished;
  const actorSkin=skinFor(actorId,adorn(atk));
  const actorKey=motionKey(actorId,adorn(atk));
  const track=fightTrack(actorId,adorn(atk),attackBranch(actorId,attackPoint,atk,def,players));
  const strike=track?.file ?? attackFile(actorSkin?.fight ?? anim[actorKey]);
  const duration=attackDuration(strike) || actorSkin?.attackMs || (timings as Record<string,number>)[actorKey] || 900;
  useEffect(()=>{
    if(ask || ended || reduced || !strike)return;
    const preload=document.createElement('link');
    preload.rel='preload'; preload.as='image'; preload.href=art(strike);
    document.head.appendChild(preload);
    return ()=>preload.remove();
  },[ask,ended,reduced,strike]);
  const defensePoint=demo ? (dodge?6:4) : Number(battle?.defender?.point || battle?.uiRolls?.[String(def?.id)] || 0);
  const avoided=evade && (attackPoint===6 ? defensePoint===6 : defensePoint>attackPoint);
  const contactTime=avoided ? track?.dodge : track?.hits[0]?.time;
  const [contact, setContact] = useState(false);
  useEffect(() => {
    if (!ended) { setContact(false); return; }
    const timer = window.setTimeout(() => setContact(true), reduced ? 0 : contactTime!=null ? contactTime*1000 : duration);
    return () => clearTimeout(timer);
  }, [ended, duration, reduced, contactTime]);
  const impact = !!ended && (contact || reduced);
  useEffect(()=>{
    if (ask) {
      setArrived(false);setRevealed(false);setFinished(false);
      return;
    }
    const timers=[
      window.setTimeout(()=>{if(!skipIntro)playSound(24);},0),
      window.setTimeout(()=>setArrived(true),200),
      window.setTimeout(()=>setRevealed(true),700),
      window.setTimeout(()=>setFinished(true),1250)
    ];
    return ()=>timers.forEach(id=>clearTimeout(id));
  },[ask,skipIntro]);
  const onStage=!ask && (instant || arrived);
  useEffect(()=>{
    if (!onStage) return;
    setBattle(true,music);
    return ()=>setBattle(false);
  },[onStage,music]);
  const atkCount=demo?Number(played):battle?.attacker?.useCards?.length ?? 0;
  const defCount=demo?0:battle?.defender?.useCards?.length ?? 0;
  const sounded=useRef([0,0]);
  useEffect(()=>{
    if (ask) sounded.current=[0,0];
    if (!onStage || (!revealed && !instant) || skipIntro) return;
    const timers:number[]=[];
    [atkCount,defCount].forEach((count,side)=>{
      for(let i=sounded.current[side];i<count;i++) {
        timers.push(window.setTimeout(()=>{
          sounded.current[side]=i+1;
          playSound(side===0?38:39);
        },(i-sounded.current[side])*100));
      }
    });
    return ()=>timers.forEach(id=>clearTimeout(id));
  },[atkCount,defCount,onStage,revealed,instant,ask,skipIntro]);
  const rolled = demo ? step >= 3 : attackPoint > 0;
  useEffect(() => {
    if (rolled && !ask) playSound(attackPoint === 6 ? 510 : 509);
  }, [rolled, ask, attackPoint]);
  useEffect(() => {
    if (ended) playSound(501);
  }, [ended]);
  useEffect(() => {
    if (impact) playSound(evade ? 203 : attackPoint === 6 ? 503 : 504);
  }, [impact, evade, attackPoint]);
  const initialHp=useRef(startingHp??(ended?undefined:def?.hp));
  useEffect(()=>{
    if(!ended && def?.hp!=null && initialHp.current==null)initialHp.current=def.hp;
  },[ended,def?.hp]);
  const damage=demo ? dodge?0:played?3:1 : Math.max(Math.abs(Number(battle?.defender?.incHp || 0)),
    (initialHp.current??0)-(def?.hp??initialHp.current??0));
  const chain=ended && !reduced && !demo?resolveChain(battle?.defender,players,initialHp.current):undefined;
  const chainDamage=Math.max(0,-Number(battle?.defender?.chainAttackDamage??0));
  const [chainPhase,setChainPhase]=useState<'waiting'|'enter'|'hit'|'done'>('waiting');
  const chainClipData=chain?.clip,chainTrack=chain?.track;
  useEffect(()=>{
    setChainPhase('waiting');
    if(!chainClipData || !chainTrack)return;
    const timers=[
      window.setTimeout(()=>setChainPhase('enter'),duration),
      window.setTimeout(()=>setChainPhase('hit'),duration+chainTrack.hits[0].time*1000),
      window.setTimeout(()=>setChainPhase('done'),duration+chainClipData.duration*1000),
    ];
    return ()=>timers.forEach(clearTimeout);
  },[chainClipData,chainTrack,duration]);
  const entering=!!chain && chainPhase==='enter';
  const secondary=!!chain && (chainPhase==='hit'||chainPhase==='done');
  const primaryDamage=chain?Math.max(0,-(battle?.defender?.incHp??0)):damage;
  const dead=demo ? !!def?.hp && def.hp<=damage : (def?.hp ?? battle?.defender?.hp ?? Infinity)<=0 ||
    (initialHp.current!=null && initialHp.current+Number(battle?.defender?.incHp || 0)-(chain?chainDamage:0)<=0);
  const camera=useFightCamera({hero:actorId,item:adorn(atk),track,duration,damage:primaryDamage,dead,chain,chainDamage,
    detach:phase===steps[2] || phase===steps[3] || (!demo && attackPoint>0) || !!ended,
    approach:!!battle?.uiChoice || !!ended,ended:!!ended,avoided:!!avoided,disabled:ask||reduced});
  // The camera owns the timeline clock. Give late-decoding WebP clips time to
  // settle too, but always release the UI on missing assets or a suspended tab.
  const chainMs=(chainClipData?.duration??0)*1000;
  useEffect(()=>{
    if(!ended || !onPlaybackEnd || demo)return;
    const el=camera.current;
    const tail=dead?cameraData.steps.BattleStep_ExHit.duration+cameraData.steps.BattleStep_SoloWin.duration
      :cameraData.steps.BattleStep_Draw.duration;
    const limit=Math.max(2150,duration+chainMs+tail*1000);
    const hasCamera=!!el && !reduced && !!getActorLayout(actorId,adorn(atk));
    let frame=0;
    const check=()=>{
      if(el?.dataset.playbackComplete==='true' &&
          !el.querySelector('.fight-actor:is([data-motion="attack"],[data-motion="hit"],[data-motion="dodge"],[data-motion="cheer"]),.fight-chain,video.fight-timeline-video:not([hidden])')){
        onPlaybackEnd();
      }else frame=requestAnimationFrame(check);
    };
    if(hasCamera)frame=requestAnimationFrame(check);
    const guard=window.setTimeout(onPlaybackEnd,reduced?2150:limit+(hasCamera?2000:0));
    return ()=>{cancelAnimationFrame(frame);clearTimeout(guard)};
  },[ended,onPlaybackEnd,demo,camera,duration,chainMs,dead,reduced,actorId,atk]);
  const [won,setWon]=useState(false);
  useEffect(()=>{
    const stage=camera.current;
    setWon(!!stage?.dataset.solo);
    const win=()=>setWon(true);
    stage?.addEventListener('fightwin',win);
    return ()=>stage?.removeEventListener('fightwin',win);
  },[ask,ended,camera]);
  if (ask) return <Challenge key={request?.sn} attacker={initiator} observer={observer} monster={!!foe && monsters.some(m=>m.id===foe.id)} foe={foe} pve={pve} pursuit={!!data.isPursuit} counter={!!data.fightBack}
    locked={locked} disabled={busy} choose={choose}/>;
  const pair = battle;
  const demoDef = demo && ended && def && !dodge && def.hp != null
    ? {...def,hp:Math.max(0,def.hp-(played ? 3 : 1))} : def;
  const originX=(getActorLayout(actorId,adorn(atk))?.attack??0)*.001;
  const special=stageKey.slice('FightBackGround_'.length);
  const forest=stageKey==='FightBackGround_117006';
  const floor=forest || stage.front || ['120003','121_03'].includes(special) ? undefined : (stage.floor ?? platforms.FightBackGround.floor);
  return <div ref={camera} className={'fight-stage'+(cardReady?' fight-cards':'')+(impact?' fight-impact':'')}
    data-platform={stageKey} data-ready={onStage} data-revealed={instant||revealed}>
    <img className="fight-wall" src={art(stage.bg)} alt=""/>
    <div className="fight-scene" aria-hidden="true">
      {forest && onStage && <ForestStage track={track} ended={!!ended} reduced={reduced}/>}
      {!reduced && onStage && <StagePlanes stage={stageKey} track={track} ended={!!ended} won={won}
        origin={originX}/>}
      <StageObjects won={won} stage={stageKey} track={track} ended={!!ended} moving={!!battle?.uiChoice} reduced={reduced} front={false}/>
      {floor && <div className={'fight-platform'+(floor.includes('121_03')||floor.includes('120003')?' single':'')}>
        <img src={art(floor)} alt=""/><img src={art(floor)} alt=""/>
      </div>}
      {ended && !reduced && <AttackLayers origin={originX} track={track} front={false}/>}
    </div>
    {!reduced && <AttackParticles track={track} ended={!!ended} origin={originX} front={false}/>}
    {ended && !reduced && <AttackLayers origin={originX} track={track} front/>}
    {!reduced && <AttackParticles track={track} ended={!!ended} origin={originX} front/>}
    {!reduced && <FightMovies track={track} ended={!!ended}/>}
    <StageObjects won={won} stage={stageKey} track={track} ended={!!ended} moving={!!battle?.uiChoice} reduced={reduced} front/>
    {result && canSkip && onPlaybackEnd && <button type="button" className="fight-skip-replay"
      onClick={onPlaybackEnd}>跳过动画 ›</button>}
    {!instant && <FightIntro done={()=>setFinished(true)}/>}
    <h2 aria-live="polite">{demo && <small>试玩</small>}{chain && chainPhase!=='done'?(entering||secondary?'连携攻击':'攻击中'):label}</h2>
    {!cardReady && <div className="fight-values">
      <strong style={{backgroundImage:`url(${art('red.webp')})`}}>攻击方　{atk?.nick || atk?.name || atk?.heroName}</strong>
      <strong style={{backgroundImage:`url(${art('blue.webp')})`}}>{def?.nick || def?.name || def?.heroName}　防守方</strong>
    </div>}
    <div className="fight-pair" style={fightLayout(actorId,adorn(atk))}>
      <Fighter attack approach={approaching && !ended?approach:undefined} track={track} impact={impact} unit={atk} role={pair?.attacker} action={won?'cheer':ended?'attack':'idle-attack'}
        roll={demo && step<3?undefined:attackPoint}
        used={played || !!pair?.cardUseState?.[String(atk?.id)]}/>
      {!instant && !revealed && <strong className="fight-vs">VS</strong>}
      {chain && (entering || chainPhase==='hit') && <div className="fight-actor fight-chain" aria-hidden="true">
        <img src={art(chain.file)} alt="" className="frame-aligned"
          style={motionLayout(art(chain.file),chain.actor.heroId,chain.item,'attack')}/>
      </div>}
      <Fighter key={secondary?'chain':'main'} attack={false} track={secondary?chainTrack:avoided?undefined:track}
        damageOverride={secondary?chainDamage:chain?primaryDamage:undefined}
        impact={impact && !entering} unit={chain && def && initialHp.current!=null?
          {...def,hp:Math.max(0,initialHp.current-(impact?primaryDamage:0)-(secondary?chainDamage:0))}:impact ? demoDef : def}
        role={pair?.defender} action={entering || !impact?'idle-defense':avoided && !secondary?'dodge':'guard'}
        roll={demo && !ended?undefined:defensePoint}
        used={!!pair?.cardUseState?.[String(def?.id)]}/>
    </div>
    <div className="fight-controls" style={buttons}>
      {!demo && phase===steps[1] && !cardReady && <button type="button" disabled={busy}
        onClick={()=>act({action:'battleCard',cardUid:0,expectedSn:request?.sn})}>跳过出牌</button>}
      {demo && step===1 && <button aria-label="打出攻击（中）" type="button" onClick={()=>{setPlayed(true);choose(true);}}>
        <img src={assetUrl('art/cards/10001.webp')} alt=""/>出牌
      </button>}
      {phase===steps[3] && <button type="button" disabled={busy} onClick={()=>choose(false)}>防御<small>DEFEND</small></button>}
      {(demo || phase===steps[2] || phase===steps[3]) &&
        <button type="button" disabled={busy || (phase===steps[3] && cannotDodge)} onClick={()=>choose(true)}>
          {phase===steps[3] && attackPoint>0 && <em>{attackPoint===6?'=':'>'} {attackPoint}</em>}
          {ended?'返回棋盘':phase===steps[1]?'跳过出牌':phase===steps[2]?'攻击':'闪避'}
          <small>{ended?'BACK':phase===steps[1]?'READY':phase===steps[2]?'ROLL!':cannotDodge?'不可闪避':'DODGE'}</small>
        </button>}
    </div>
  </div>;
}

