import { skinFor, skinCard } from '../shared/wardrobe';
import { setBattle, playSound } from '../shared/audio';
import { FightBuffs } from './Buffs';
import { useContext, useEffect, useRef, useState } from 'react';
import type { GameBattleRole, GameBattleSnapshot, GamePlayerSnapshot, GameMonsterSnapshot, PendingAction } from '../shared/api';
import { motionKey, ReducedMotion } from '../shared/arenaMotion';
import { assetUrl } from '../shared/config';
import busts from '../shared/fightBust.json';
import motions from '../shared/fightMotion.json';
import timings from '../shared/fightTiming.json';
import board from '../shared/boardMotion.json';
import '../styles/fight.css';

const anim: Record<string, Record<string, string>> = motions;
const idle: Record<string, Partial<Record<'idle' | 'hit', {file: string}>>> = board;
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

// Keep the same actors mounted through the last frame, even if the room clears battle.
export function useFightPresentation(battle: Props['battle'], pending: PendingAction[], roomId?: number) {
  const prompt = pending.some(a => steps.includes(a.name || ''));
  const active = !!(battle?.attacker && battle.defender && !battle.isEnd);
  const id = battle ? [roomId, battle.battleId ?? [battle.attacker?.playerId, battle.defender?.playerId].join('-')].join('/') : '';
  const last = useRef<{id: string; battle: GameBattleSnapshot} | null>(null);
  const [finish, setFinish] = useState<GameBattleSnapshot | null>(null);
  const ending = !!battle?.isEnd && last.current?.id === id && !!id && !prompt;
  const finalBattle = ending && battle ? {
    ...battle, attacker: battle.attacker ?? last.current?.battle.attacker,
    defender: battle.defender ?? last.current?.battle.defender,
  } : null;
  useEffect(() => {
    if (active && battle) last.current = {id, battle};
    if (active || prompt) setFinish(null);
    else if (ending && battle) {
      last.current = null;
      setFinish(finalBattle);
    }
  }, [active, prompt, ending, battle, id, finalBattle]);
  const nextAction = pending.length > 0;
  useEffect(() => {
    if (!finish) return;
    const timer = window.setTimeout(() => setFinish(null), nextAction ? 950 : 2150);
    return () => clearTimeout(timer);
  }, [finish, nextAction]);
  useEffect(() => {
    setFinish(null);
  }, [roomId]);
  return {
    visible: prompt || (!nextAction && active) || ending || !!finish,
    battle: active || prompt ? battle : finalBattle ?? finish ?? battle,
  };
}

function Fighter({ unit, role, attack, action, roll, used, impact }: {
  unit?: Unit; role?: GameBattleRole; attack: boolean; action: string; impact: boolean; roll?: number; used?: boolean;
}) {
  const reduced = useContext(ReducedMotion);
  const id = role?.heroId || unit?.heroId;
  const side = attack ? 'attack' : 'defense';
  const key = motionKey(id, unit?.useAdorn);
  const skin = skinFor(id,unit?.useAdorn);
  const files = skin?.fight ?? anim[key];
  const hp = unit?.hp ?? role?.hp;
  const [startHp,setStartHp] = useState(hp);
  useEffect(() => {
    if (startHp == null && hp != null) setStartHp(hp);
  }, [hp,startHp]);
  const lost = Math.max(0, (startHp ?? 0) - (hp ?? startHp ?? 0), -Number(role?.incHp || 0));
  const damage = impact ? lost : 0;
  const reaction = damage ? 'hit' : action;
  const striking = attack && action === 'attack' && !damage;
  const fx = !reduced && striking && files
    ? ['effect','effect-line','attack-effect','attack-hard-vfx','move-effect'].filter(k => files[k]) : [];
  const name = unit?.nick || unit?.name || unit?.heroName || (attack ? '进攻方' : '防守方');
  const clip = files?.[reaction] ?? (reaction === 'attack'
    ? files?.['attack-normal'] ?? files?.['attack-lite'] ?? files?.['attack-hard'] : undefined);
  const fallback = (skin?.clips ?? idle[key])?.[reaction === 'hit' ? 'hit' : 'idle'];
  const standby = files?.['idle-' + side] || files?.['idle-' + (attack ? 'defense' : 'attack')];
  const portrait = skinCard(id,unit?.useAdorn) || id && assetUrl(id === 130 ? 'art/motion/' + key + '-still.webp' : 'art/heroes/' + id + '.webp');
  const candidates = reduced ? [portrait] : [clip && art(clip),
    reaction === 'hit' && fallback && assetUrl('art/motion/' + fallback.file),
    standby && art(standby), idle[key]?.idle && assetUrl('art/motion/' + idle[key]!.idle!.file), portrait];
  const [failed,setFailed] = useState<string[]>([]);
  const src = candidates.find((url): url is string => !!url && !failed.includes(url));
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
    <div className="fight-actor" data-motion={reaction}>
      {src ? <img key={reaction} src={src} alt="" draggable={false} onError={()=>setFailed(prev=>[...prev,src])}/> : <strong>?</strong>}
      {fx.map(k => <img className="fight-layer" key={k} src={art(files[k])} alt="" />)}
      {!reduced && striking && <i className="fight-arc" aria-hidden="true"/>}
      {impact && (!attack || damage > 0) && <span className={'fight-response response-' + reaction} aria-hidden="true">
        {reaction === 'hit' ? '✦' : reaction === 'dodge' ? '闪避' : '防御'}
      </span>}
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
  const reduced = useContext(ReducedMotion);
  const duration = skinFor(battle?.attacker?.heroId || atk?.heroId,atk?.useAdorn)?.attackMs ?? (timings as Record<string,number>)[motionKey(battle?.attacker?.heroId || atk?.heroId, atk?.useAdorn)] ?? 900;
  const [contact, setContact] = useState(false);
  useEffect(() => {
    if (!ended) { setContact(false); return; }
    const timer = window.setTimeout(() => setContact(true), reduced ? 0 : Math.min(520, duration * .4));
    return () => clearTimeout(timer);
  }, [ended, duration, reduced]);
  const impact = !!ended && (contact || reduced);
  useEffect(() => {
    if (ask) return;
    // StrictMode 会立即重挂载，避免重复播放开战音效。
    const timer = window.setTimeout(() => {
      setBattle(true);
      playSound(24);
    }, 0);
    return () => { window.clearTimeout(timer); setBattle(false); };
  }, [ask]);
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
  if (ask) return <Challenge foe={foe} pve={pve} pursuit={!!data.isPursuit} counter={!!data.fightBack}
    locked={locked} disabled={busy} choose={choose}/>;
  const pair = battle;
  const demoDef = demo && ended && def && !dodge && def.hp != null
    ? {...def,hp:Math.max(0,def.hp-(played ? 3 : 1))} : def;
  return <div className={'fight-stage'+(cardReady?' fight-cards':'')+(impact?' fight-impact':'')}
    style={{backgroundImage:'url('+art('back.webp')+')'}}>
    <img className="fight-edge edge-top" src={art('top.webp')} alt=""/>
    <img className="fight-edge edge-bottom" src={art('bottom.webp')} alt=""/>
    <h2 aria-live="polite">{demo && <small>试玩</small>}{label}</h2>
    {!cardReady && <div className="fight-values">
      <strong style={{backgroundImage:`url(${art('red.webp')})`}}>攻击方　{atk?.nick || atk?.name || atk?.heroName}</strong>
      <strong style={{backgroundImage:`url(${art('blue.webp')})`}}>{def?.nick || def?.name || def?.heroName}　防守方</strong>
    </div>}
    <div className="fight-pair">
      <Fighter attack impact={impact} unit={atk} role={pair?.attacker} action={ended?'attack':'idle-attack'}
        roll={demo && step<3?undefined:attackPoint}
        used={played || !!pair?.cardUseState?.[String(atk?.id)]}/>
      <strong className="fight-vs">VS</strong>
      <Fighter attack={false} impact={impact} unit={impact ? demoDef : def} role={pair?.defender} action={impact ? evade ? 'dodge' : 'guard' : 'idle-defense'}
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

