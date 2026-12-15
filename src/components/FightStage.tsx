import { FightBuffs } from './Buffs';
import { useContext, useEffect, useRef, useState } from 'react';
import type { GameBattleRole, GameBattleSnapshot, GamePlayerSnapshot, GameMonsterSnapshot, PendingAction } from '../shared/api';
import { motionKey, ReducedMotion } from '../shared/arenaMotion';
import { assetUrl } from '../shared/config';
import motions from '../shared/fightMotion.json';
import board from '../shared/boardMotion.json';
import '../styles/fight.css';

const anim: Record<string, Record<string, string>> = motions;
const idle: Record<string, {idle?: {file: string}}> = board;
const art = (file: string) => assetUrl('art/fight/' + file);
const steps = ['AskBattleC2S','BattleUseCardC2S','BattleThrowDiceC2S','BattleChoiceC2S'];
type Unit = GamePlayerSnapshot & {name?: string};
type Props = {
  players: GamePlayerSnapshot[];
  monsters: GameMonsterSnapshot[];
  myId: number;
  pending: PendingAction[];
  battle?: GameBattleSnapshot | null;
  busy: boolean;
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
  const motion = files?.[damage ? 'hit' : action] ?? files?.['idle-' + side];
  const fallback = idle[key]?.idle;
  const portrait = id && assetUrl(id === 130 ? 'art/motion/' + key + '-still.webp' : 'art/heroes/' + id + '.webp');
  const src = !reduced && motion ? art(motion) : !reduced && fallback ? assetUrl('art/motion/' + fallback.file) : portrait;
  const value = attack ? role?.atk ?? unit?.attack ?? unit?.atk : role?.def ?? unit?.defense ?? unit?.def;
  const low = attack ? role?.minAtk : role?.minDef;
  const high = attack ? role?.maxAtk : role?.maxDef;
  const [failed,setFailed] = useState('');
  return <section className={'fight-unit fight-' + side}>
    <div className="fight-name">{unit?.nick || unit?.name || unit?.heroName || (attack ? '进攻方' : '防守方')}
      <span>♥ {unit?.hp ?? role?.hp ?? '—'}/{unit?.maxHp ?? role?.maxHp ?? '—'}</span>
    </div>
    <div className="fight-stat" style={{backgroundImage:'url('+art(side+'.webp')+')'}}>
      <img src={art(attack ? 'sword.webp' : 'shield.webp')} alt={attack ? '攻击' : '防御'}/>
      <b>{low != null && high != null && low !== high ? Number(low)+'–'+Number(high) : value ?? high ?? '—'}</b>
    </div>
    {unit && <FightBuffs unit={unit} />}
    <div className="fight-actor">
      {src && failed !== src ? <img key={action} src={src} alt="" draggable={false} onError={()=>setFailed(src)}/> : <strong>?</strong>}
      {roll != null && <b className="fight-roll">⚄ {roll}</b>}
      {damage > 0 && <b className="fight-damage">−{damage}</b>}
    </div>
    {used && <small>已出牌</small>}
  </section>;
}

export function FightStage({players,monsters,myId,pending,battle,busy,act,demo,close}:Props) {
  const [step,setStep] = useState(0);
  const [dodge,setDodge] = useState(false);
  const [played,setPlayed] = useState(false);
  const request = pending.find(a => steps.includes(a.name || ''));
  const phase = demo ? steps[step] : request?.name;
  const ask = phase === steps[0];
  const data = request?.data ?? {};
  const me = players.find(p => p.id === myId);
  const opponent = Number(data.askPlayerId);
  const resolve = (role?:GameBattleRole): Unit | undefined =>
    (role?.playerId ? players.find(p=>p.id===role.playerId) ?? monsters.find(p=>p.id===role.playerId) : undefined)
    ?? monsters.find(m=>m.heroId && m.heroId===role?.heroId)
    ?? players.find(p=>p.heroId && p.heroId===role?.heroId);
  const foe = demo ? players[1] : opponent && opponent !== myId
    ? players.find(p=>p.id===opponent) ?? monsters.find(m=>m.id===opponent)
    : monsters.find(m=>m.nodeId != null && m.nodeId===me?.nodeId && (m.hp ?? 1)>0);
  const atk = ask || demo ? me : resolve(battle?.attacker);
  const def = ask || demo ? foe : resolve(battle?.defender);
  const ended = demo ? step===4 : !phase && battle?.isEnd;
  const evade = demo ? dodge : battle?.uiChoice?.dodge ?? battle?.defender?.dodge;
  const mode = data.isPursuit ? '追击' : '挑战';
  const cardReady = !demo && phase===steps[1] && !!myId &&
    [battle?.attacker,battle?.defender].some(role=>Number(role?.playerId)===myId);
  const label = ask ? '是否发起'+mode+'？'+(data.fightBack?'（对手可反击）':'') : ended ? '战斗结束' : phase===steps[1] ? (demo || cardReady ? '选择战斗卡牌' : '等待攻防信息')
    : phase===steps[2] ? '投掷战斗骰' : phase===steps[3] ? '选择防守策略'
    : battle?.uiChoice ? (evade ? '选择了闪避' : '选择了防御') : '等待对方行动';
  function choose(yes:boolean) {
    if (busy) return;
    if (demo) {
      if (ended || (ask && !yes)) return close();
      if (step===3) setDodge(yes);
      setStep(step+1);
    } else if (ask) act({action:'askBattle',isBattle:yes});
    else if (phase===steps[3]) act({action:'battleChoice',dodge:yes});
    else if (phase===steps[2]) act({action:'battleDice'});
  }
  const pair = ask ? null : battle;
  const demoDef = demo && ended && def && !dodge && def.hp != null
    ? {...def,hp:Math.max(0,def.hp-(played ? 3 : 1))} : def;
  return <div className={'fight-stage'+(cardReady?' fight-cards':'')}
    style={{backgroundImage:'url('+art('back.webp')+')'}}>
    <h2 aria-live="polite">{demo && <small>试玩</small>}{label}</h2>
    <div className="fight-pair">
      <Fighter attack unit={atk} role={pair?.attacker} action={ended?'attack':'idle-attack'}
        roll={demo && step>=3?5:pair?.uiRolls?.[String(pair.attacker?.playerId ?? 0)]}
        used={played || !!pair?.cardUseState?.[String(atk?.id)]}/>
      <strong className="fight-vs">VS</strong>
      <Fighter attack={false} unit={demoDef} role={pair?.defender} action={ended && evade?'dodge':'idle-defense'}
        roll={demo && ended?(dodge?6:4):pair?.uiRolls?.[String(pair.defender?.playerId ?? 0)]}
        used={!!pair?.cardUseState?.[String(def?.id)]}/>
    </div>
    <div className="fight-controls">
      {!demo && phase===steps[1] && !cardReady && <button type="button" disabled={busy}
        onClick={()=>act({action:'battleCard',cardUid:0})}>跳过出牌</button>}
      {demo && step===1 && <button type="button" onClick={()=>{setPlayed(true);choose(true);}}>
        <img src={assetUrl('art/cards/10001.webp')} alt=""/>打出攻击（中）
      </button>}
      {(ask || phase===steps[3]) && <button type="button" disabled={busy} onClick={()=>choose(false)}>{ask?'放弃':'防御'}</button>}
      {(demo || ask || phase===steps[2] || phase===steps[3]) &&
        <button type="button" disabled={busy} onClick={()=>choose(true)}>{ask?'发起'+mode:ended?'返回棋盘':phase===steps[1]?'跳过出牌':phase===steps[2]?'掷骰':'闪避'}</button>}
    </div>
  </div>;
}

