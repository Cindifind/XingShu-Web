import { FightBuffs } from './Buffs';
import { useContext, useEffect, useRef, useState } from 'react';
import type { GameBattleRole, GameBattleSnapshot, GamePlayerSnapshot, GameMonsterSnapshot, PendingAction } from '../shared/api';
import { motionKey, ReducedMotion } from '../shared/arenaMotion';
import { assetUrl } from '../shared/config';
import busts from '../shared/fightBust.json';
import motions from '../shared/fightMotion.json';
import board from '../shared/boardMotion.json';
import '../styles/fight.css';

const anim: Record<string, Record<string, string>> = motions;
const idle: Record<string, {idle?: {file: string}}> = board;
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
  pve?: boolean;
  act: (body: Record<string, unknown>) => void;
  demo?: boolean;
  close: () => void;
};

export function useFightVisible(battle: Props['battle'], pending: PendingAction[]) {
  const prompt = pending.some(a => steps.includes(a.name || ''));
  const active = !!(battle?.attacker && battle.defender && !battle.isEnd);
  const id = String(battle?.battleId ?? '');
  const last = useRef('');
  const [ending, setEnding] = useState<string | null>(null);
  useEffect(() => {
    setEnding(null);
    if (active) last.current = id;
    else if (battle?.isEnd && last.current === id && id && !prompt) {
      setEnding(id);
      const timer = window.setTimeout(() => setEnding(null), 1500);
      return () => clearTimeout(timer);
    } else last.current = '';
  }, [active,id,battle?.isEnd,prompt]);
  return prompt || (!pending.length && (active || (id === ending && !!battle?.isEnd)));
}

function Fighter({ unit, role, attack, action, roll, used }: {
  unit?: Unit; role?: GameBattleRole; attack: boolean; action: string; roll?: number; used?: boolean;
}) {
  const reduced = useContext(ReducedMotion);
  const id = role?.heroId || unit?.heroId;
  const side = attack ? 'attack' : 'defense';
  const key = motionKey(id, unit?.useAdorn);
  const files = anim[key];
  const hp = unit?.hp ?? role?.hp;
  const [startHp,setStartHp] = useState(hp);
  useEffect(() => {
    if (startHp == null && hp != null) setStartHp(hp);
  }, [hp,startHp]);
  const damage = hp == null || startHp == null ? 0 : Math.max(0,startHp-hp);
  const name = unit?.nick || unit?.name || unit?.heroName || (attack ? '进攻方' : '防守方');
  const motion = files?.[damage ? 'hit' : action] ?? files?.['idle-' + side];
  const fallback = idle[key]?.idle;
  const portrait = id && assetUrl(id === 130 ? 'art/motion/' + key + '-still.webp' : 'art/heroes/' + id + '.webp');
  const src = !reduced && motion ? art(motion) : !reduced && fallback ? assetUrl('art/motion/' + fallback.file) : portrait;
  const value = attack ? role?.atk ?? unit?.attack ?? unit?.atk : role?.def ?? unit?.defense ?? unit?.def;
  const low = attack ? role?.minAtk : role?.minDef;
  const high = attack ? role?.maxAtk : role?.maxDef;
  const [failed,setFailed] = useState('');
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
    <div className="fight-actor">
      {src && failed !== src ? <img key={action} src={src} alt="" draggable={false} onError={()=>setFailed(src)}/> : <strong>?</strong>}
      {roll != null && roll > 0 && <b key={roll} className="fight-roll"
        style={{backgroundImage:`url(${art('point'+(unit?.slot ?? 4)+'.webp')})`}}>{roll}</b>}
      {damage > 0 && <b className="fight-damage" style={{backgroundImage:`url(${art("burst.webp")})`}}>−{damage}</b>}
    </div>
    {used && <img className="fight-ready" alt="已出牌" src={art("ready.webp")} />}
  </section>;
}

const portraits: Record<string,string> = busts;

function Challenge({foe, pve, pursuit, counter, locked, disabled, choose}: {
  foe?: Unit; pve?: boolean; pursuit: boolean; counter: boolean; locked: boolean;
  disabled: boolean; choose: (accept: boolean) => void;
}) {
  const [hidden, setHidden] = useState(false);
  const id = foe?.heroId;
  const variant = pve ? Number(!!foe?.maxHp && (foe.hp ?? 0) * 2 >= foe.maxHp) : Number((foe?.gold ?? 0) >= 20);
  const bust = portraits[id+'-'+variant] ?? portraits[id+'-0'] ?? portraits[id+'-1'];
  const name = foe?.nick || foe?.name || foe?.heroName || '对手';
  const prompt = pursuit ? '发起追击' : '发起战斗';
  return <div className={'pk-window'+(hidden?' pk-hidden':'')}>
    {!hidden && <section className="pk-scene" role="dialog" aria-label={prompt}>
      <img className="pk-bg" src={art('back.webp')} alt="" />
      {id && <img className="pk-bust" src={bust ? art(bust) : assetUrl('art/heroes/'+id+'.webp')} alt={name}/>}
      {[0,1,2,3,4,5].map(n=><img key={n} className={'pk-shout shout-'+n} alt="" src={art('shout'+n+'.webp')} />)}
      <h2>{prompt}<small>{counter ? '对手可反击' : pursuit ? '追击机会' : '是否挑战对手？'}</small></h2>
      <div className="pk-target"><strong>{name}</strong><span>♥ {foe?.hp ?? '—'}/{foe?.maxHp ?? '—'}</span>
        <img src={art('sword.webp')} alt="攻击"/>{foe?.attack ?? foe?.atk ?? '—'}
        <img src={art('shield.webp')} alt="防御"/>{foe?.defense ?? foe?.def ?? '—'}</div>
      <div className="fight-controls" style={buttons}>
        <button type="button" disabled={disabled || locked} onClick={()=>choose(false)}>{locked?'不可离开':'离开'}<small>LEAVE</small></button>
        <button type="button" disabled={disabled} onClick={()=>choose(true)}>{pursuit?'追击':'战斗'}<small>FIGHT!</small></button>
      </div>
    </section>}
    <button className="pk-eye" type="button" aria-expanded={!hidden} onClick={()=>setHidden(!hidden)}>
      {hidden?'返回挑战':'查看棋盘'}
    </button>
  </div>;
}

export function FightStage({players,monsters,myId,pending,battle,busy,act,demo,close,pve,mode:mapType}:Props) {
  const [step,setStep] = useState(0);
  const [dodge,setDodge] = useState(false);
  const [played,setPlayed] = useState(false);
  const request = pending.find(a => steps.includes(a.name || ''));
  const phase = demo ? steps[step] : request?.name;
  const ask = phase === steps[0];
  const data = request?.data ?? {};
  const me = players.find(p => p.id === myId);
  const opponent = Number(data.askPlayerId || (!battle?.isEnd && battle?.defender?.playerId));
  const resolve = (role?:GameBattleRole): Unit | undefined =>
    (role?.playerId ? players.find(p=>p.id===role.playerId) ?? monsters.find(p=>p.id===role.playerId) : undefined)
    ?? monsters.find(m=>m.heroId && m.heroId===role?.heroId)
    ?? players.find(p=>p.heroId && p.heroId===role?.heroId);
  const nearby = [...players, ...monsters].filter(m => m.id !== myId && m.nodeId != null &&
    m.nodeId === me?.nodeId && (m.hp ?? 1) > 0);
  const foe = demo ? players[1] : opponent && opponent !== myId
    ? players.find(p=>p.id===opponent) ?? monsters.find(m=>m.id===opponent)
    : nearby.length === 1 ? nearby[0] : undefined;
  const atk: Unit | undefined = ask || demo ? me : resolve(battle?.attacker);
  const def: Unit | undefined = ask || demo ? foe : resolve(battle?.defender);
  const ended = demo ? step===4 : !phase && battle?.isEnd;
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
    if (busy || (ask && !yes && locked) || (phase===steps[3] && yes && cannotDodge)) return;
    if (demo) {
      if (ended || (ask && !yes)) return close();
      if (step===3) setDodge(yes);
      setStep(step+1);
    } else if (ask) act({action:'askBattle',isBattle:yes,expectedSn:request?.sn});
    else if (phase===steps[3]) act({action:'battleChoice',dodge:yes,expectedSn:request?.sn});
    else if (phase===steps[2]) act({action:'battleDice',expectedSn:request?.sn});
  }
  if (ask) return <Challenge foe={foe} pve={pve} pursuit={!!data.isPursuit} counter={!!data.fightBack}
    locked={locked} disabled={busy} choose={choose}/>;
  const pair = battle;
  const demoDef = demo && ended && def && !dodge && def.hp != null
    ? {...def,hp:Math.max(0,def.hp-(played ? 3 : 1))} : def;
  return <div className={'fight-stage'+(cardReady?' fight-cards':'')+(ended?' fight-impact':'')}
    style={{backgroundImage:'url('+art('back.webp')+')'}}>
    <img className="fight-edge edge-top" src={art('top.webp')} alt=""/>
    <img className="fight-edge edge-bottom" src={art('bottom.webp')} alt=""/>
    <h2 aria-live="polite">{demo && <small>试玩</small>}{label}</h2>
    {!cardReady && <div className="fight-values">
      <strong style={{backgroundImage:`url(${art('red.webp')})`}}>攻击方　{atk?.nick || atk?.name || atk?.heroName}</strong>
      <strong style={{backgroundImage:`url(${art('blue.webp')})`}}>{def?.nick || def?.name || def?.heroName}　防守方</strong>
    </div>}
    <div className="fight-pair">
      <Fighter attack unit={atk} role={pair?.attacker} action={ended?'attack':'idle-attack'}
        roll={demo && step<3?undefined:attackPoint}
        used={played || !!pair?.cardUseState?.[String(atk?.id)]}/>
      <strong className="fight-vs">VS</strong>
      <Fighter attack={false} unit={demoDef} role={pair?.defender} action={ended && evade?'dodge':'idle-defense'}
        roll={demo && ended?(dodge?6:4):pair?.uiRolls?.[String(pair.defender?.playerId ?? 0)] ?? Number(pair?.defender?.point)}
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

