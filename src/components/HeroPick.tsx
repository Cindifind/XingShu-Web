import { useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { LockKeyhole, Check, Eye, ChevronUp, ChevronDown, Dices, DoorOpen, Heart, Shield, Swords } from 'lucide-react';
import type { GamePlayerSnapshot, GameSnapshot, HeroCatalogEntry } from '../shared/api';
import { assetUrl } from '../shared/config';
import { gateHref, playHref } from '../shared/links';
import { ReducedMotion, motionKey } from '../shared/arenaMotion';
import board from '../shared/boardMotion.json';
import { readyArt, wardrobe, skinFor } from '../shared/wardrobe';
import profiles from '../shared/playerProfiles.json';
import stats from '../shared/heroPickStats.json';
import photos from '../shared/hudPhotos.json';
import '../styles/heroPick.css';

type Player = GamePlayerSnapshot;
type Props = {
  game: GameSnapshot | null;
  heroes: HeroCatalogEntry[] | null;
  pve: boolean;
  busy: boolean;
  act: (body: Record<string, unknown>) => Promise<string>;
  connectionError: string;
  onPrivateSkin?: (hero:number,item:number) => void;
};
const art = (key: string) => assetUrl('art/pick/' + key + '.webp');
const profile = (id: number) => profiles[String(id) as keyof typeof profiles];
const info = (id: number) => stats[String(id) as keyof typeof stats];
const fallback = Object.keys(profiles).map(Number);
const colors = ['#ff5059', '#a8ef58', '#48baff', '#ffc63d'];
const sample: Player[] = [101, 130, 307, 112].map((heroId, i) => ({
  id: i + 1, slot: i, heroId, nick: ['星枢', '月光汽水', '小熊饼干', '晴天布丁'][i],
  heroAffirmed: i === 1 || i === 3, pveLevel: [6, 4, 5, 6][i],
}));
const clean = (text: string) => text.replace(/\[\/?(?:color|Astral)[^\]]*\]|<[^>]*>/gi, '');

function Details({id, pve}: {id: number; pve: boolean}) {
  const hero = profile(id);
  const data = info(id);
  if (!hero || !data) return null;
  const skills = pve && hero.pveSkills?.length ? hero.pveSkills : hero.skills;
  return <div className="hp-detail">
    <h2>{hero.name}</h2><small>{hero.title}</small>
    <div className="hp-stats"><Heart/>{data.hp}<Swords/>{data.atk}<Shield/>{data.defense}</div>
    {skills.map(skill => <div className="hp-skill" key={skill.id}>
      <b>{skill.name}</b>{skill.cooldown > 0 && <em>冷却 {skill.cooldown} 回合</em>}
      <p>{clean(skill.description)}</p>
    </div>)}
  </div>;
}

const poses:Record<string,{idle?:{file:string}}> = board;

// Keep the current illustration visible until its replacement is decoded, even on fast taps.
function ReadyPortrait({hero,item,name,confirmed}:{
  hero:number;item?:number;name?:string;confirmed:boolean;
}) {
  const reduced = useContext(ReducedMotion);
  const {paint,walk} = readyArt(hero,item);
  const idle = skinFor(hero,item)?.clips?.idle ?? poses[motionKey(hero,item)]?.idle;
  const fallback = poses[String(hero)]?.idle;
  const pose = idle ?? fallback;
  const actor = (confirmed && walk) || (pose && assetUrl('art/motion/'+pose.file)) || walk;
  const [layers,setLayers] = useState([paint]);
  useEffect(()=>{
    let cancelled = false;
    const image = new Image();
    image.src = paint;
    image.decode().then(()=>{
      if (!cancelled) setLayers(old=>old.at(-1)===paint ? old : [old[old.length-1],paint]);
    }).catch(()=>{ /* Retain the last successfully loaded portrait. */ });
    return ()=>{cancelled=true;};
  },[paint]);
  useEffect(()=>{
    if(layers.length<2) return;
    const timer=window.setTimeout(()=>setLayers([layers[layers.length-1]]),reduced?0:300);
    return ()=>window.clearTimeout(timer);
  },[layers,reduced]);
  return <>
    <div className="hp-art">
      {layers.map((src,i)=><img key={src} src={src} alt={i===layers.length-1 ? name : ''}
        className={'hp-paint'+(i===0 && layers.length>1?' previous':'')}/>)}
    </div>
    {!reduced && actor && <div className="hp-actor" key={actor}>
      <img src={actor} alt="" draggable={false}/>
    </div>}
  </>;
}

function Seat({player, index, mine, level, pve}: {
  player?: Player; index: number; mine: boolean; level?: number; pve: boolean;
}) {
  const [details, setDetails] = useState(false);
  const id = Number(player?.heroId || 0);
  const hero = profile(id);
  const photo = photos[String(player?.useAdorn) as keyof typeof photos] || photos[String(id) as keyof typeof photos];
  const name = hero?.name || player?.heroName;
  return <section className={'hp-seat' + (mine ? ' mine' : '')}
    style={{'--seat': colors[index % 4], backgroundImage: 'url(' + art('frame') + ')'} as CSSProperties}>
    <div className="hp-pane">
      <img className="hp-number" src={art('p' + (index % 4 + 1))} alt={'P' + (index + 1)} />
      {id && hero ? <ReadyPortrait hero={id} item={player?.useAdorn} name={name} confirmed={!!player?.heroAffirmed}/> :
        <div className="hp-empty">{player ? '选择中…' : '等待加入'}</div>}
      {details && <Details id={id} pve={pve}/>}
      {hero && <button className="hp-info" aria-label={(details ? '返回立绘' : '查看技能') + ' · ' + name}
        aria-expanded={details} onClick={() => setDetails(!details)}>
        <img src={art(details ? 'return' : 'details')} alt=""/>
      </button>}
      {!details && player?.heroAffirmed && <img className="hp-ok" src={art('ok' + (index % 4 + 1))} alt="已锁定"/>}
      {!details && pve && !!level && !!id && <div className="hp-level" style={{backgroundImage:'url('+art('level')+')'}}>
        {player?.pveTalentId ? <img src={art('potential')} alt="潜能"/> : null}Lv.{level}
      </div>}
      {mine && <img className="hp-you" src={art('you')} alt="你"/>}
      {player && <div className="hp-label">
        <div className="hp-avatar">{photo ? <img src={assetUrl('art/hud/'+photo+'.webp')} alt=""/> : '?'}</div>
        <div><span>P{index + 1}　{name || '未选择'}</span><strong>{player.nick || '玩家 ' + (index+1)}</strong></div>
      </div>}
    </div>
  </section>;
}

function Preparation({game, me, busy, act, loading, advance, choice, choose, onPrivateSkin}: Pick<Props,'game'|'busy'|'act'> & {
  choice?:number; choose:(item:number)=>void; onPrivateSkin?:Props['onPrivateSkin'];
  me?: Player; loading: boolean; advance: (skin: number) => void;
}) {
  const heroId = Number(me?.heroId);
  const variants = wardrobe(heroId,game?.ownedSkins);
  const equipped = variants.find(s=>s.id===me?.useAdorn && s.owned) ?? variants.find(s=>s.default);
  const selected = variants.find(s=>s.id===choice) ?? equipped;
  const current = selected?.id ?? 0;
  const local = !!selected && !selected.owned;
  const strip = useRef<HTMLDivElement>(null);
  const reduced = useContext(ReducedMotion);
  useEffect(()=>{
    strip.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({
      block:'nearest',inline:'nearest',behavior:reduced?'instant':'smooth',
    });
  },[current,reduced]);
  const [waiting, waitFor] = useState<number>();
  const sent = useRef(false);
  const [attempt, retry] = useState(0);
  const [submitted, submit] = useState(false);
  const [error, fail] = useState('');
  const ready = loading ? !game || Number(me?.loadProgress) >= 100 : !!me?.affirmedSkin;
  const rejection = game?.lastError;
  const previous = useRef(rejection?.t);
  useEffect(() => {
    if (!rejection || rejection.t === previous.current) return;
    previous.current = rejection.t;
    if (!rejection.proto || rejection.proto.includes(loading ? 'RefreshRoomState' : 'ChooseSkin')) {
      fail(rejection.msg || (loading ? '上报失败，请重试' : '皮肤未确认，请换用默认造型或重试'));
      submit(false);
    }
  }, [rejection, loading]);
  useEffect(() => {
    if (!loading || ready || busy || sent.current || !game || !me) return;
    sent.current = true;
    submit(true);
    void act({action:'loadProgress', progress:100}).then(msg => {
      if (msg) { fail(msg); submit(false); }
    });
  },[loading, ready, busy, game, me, act, attempt]);
  useEffect(() => {
    if (!submitted || ready) return;
    const timer = window.setTimeout(() => {
      fail('尚未收到服务器确认，可重试');
      submit(false);
    }, 6000);
    return () => window.clearTimeout(timer);
  },[submitted, ready]);
  // Client selects an owned item first, then confirms with useAdorn=0 after its echo.
  useEffect(() => {
    if (!waiting || busy || !submitted || ready || me?.useAdorn !== waiting) return;
    waitFor(undefined);
    void act({action:'chooseSkin',heroId,useAdorn:0,affirmed:true}).then(msg=>{
      if (msg) { fail(msg); submit(false); }
    });
  },[waiting,busy,submitted,ready,me?.useAdorn,heroId,act]);
  const disabled = busy || !me || ready || submitted;
  async function confirm() {
    if (!game) return advance(current);
    if (disabled || !heroId) return;
    fail('');
    submit(true);
    onPrivateSkin?.(heroId,local ? current : 0);
    const change = selected?.owned && selected.id !== equipped?.id;
    waitFor(change ? current : undefined);
    const msg = await act({action:'chooseSkin',heroId,useAdorn:change ? current : 0,affirmed:!change});
    if (msg) { fail(msg); submit(false); }
  }
  return <div className="hp-tray">
    {loading ? <div className="hp-load" role="status">
      <b>{ready ? '加载完成 · 100%' : error || '正在上报加载进度…'}</b>
      <progress max="100" value={ready ? 100 : undefined}/>
      {ready ? '等待其他玩家加载完成' : error && <button disabled={busy} onClick={() => {
        sent.current=false; fail(''); retry(n=>n+1);
      }}>重新上报</button>}
    </div> : <>
      <div className="hp-wardrobe">
        <header><b>{profile(heroId)?.name || me?.heroName}　/　{selected?.name.split('-')[0]}</b>
          <span>已拥有 {variants.filter(s=>s.owned).length} / {variants.length}</span>
        </header>
        <div className="hp-skins" ref={strip}>{variants.map(s =>
          <button key={s.id} aria-pressed={s.id===current} disabled={disabled} title={s.name}
            onClick={()=>{choose(s.id);fail('');}}>
            <img src={assetUrl('art/hud/'+s.photo+'.webp')} alt=""/>
            <span>{s.name.split('-')[0]}</span>
            <i aria-label={s.owned?'已拥有':'未拥有'}>{s.owned ? <Check/> : <LockKeyhole/>}</i>
          </button>)}</div>
        <small role="status" className={local?'local':''}>
          {local && <span><Eye/> 未拥有该皮肤，仅自己可见</span>}
          {error || (ready ? '已确认，等待其他玩家' : submitted ? '正在确认…' :
            !selected ? '等待角色信息' : selected.default ? '默认造型' :
            !selected.clips && current!==100130002 ? '使用默认动作' : local ? '' : '已拥有，可在对局中展示')}
        </small>
      </div>
      <button className="hp-confirm" disabled={disabled || !heroId} onClick={confirm}
        style={{'--normal':'url('+art('confirm')+')','--pressed':'url('+art('pressed')+')'} as CSSProperties}>
        <span>{ready?'已确认':local?'试穿':'确定'}</span>
      </button>
    </>}
  </div>;
}

export function HeroPick({game, heroes, pve, busy, act, connectionError, onPrivateSkin}: Props) {
  const [choice, setChoice] = useState<number>();
  const [demoState, setDemoState] = useState(10);
  const [demo, setDemo] = useState(sample);
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState<number | 'lock' | null>(null);
  const [error, setError] = useState('');
  const players = [...(game?.players ?? demo)].sort((a,b) => (a.slot ?? 0) - (b.slot ?? 0));
  const me = game ? players.find(p => p.id === game.myPlayerId || p.isSelf) : demo[0];
  const selected = Number(me?.heroId || 0);
  const locked = Boolean(me?.heroAffirmed || me?.affirmedSkin);
  // 自己锁定即可选皮肤，房间可能仍在等待其他玩家选人。
  const phase = game?.state === 10 && selected && locked ? 15 : game?.state ?? demoState;
  useEffect(()=>{if(phase===10) setChoice(undefined);},[phase,selected]);
  const roster = game && heroes?.length ? heroes.map(h => Number(h.id)) : fallback;
  const [portrait, setPortrait] = useState(() => window.matchMedia('(orientation: portrait)').matches);
  useEffect(() => {
    const media = window.matchMedia('(orientation: portrait)');
    const update = () => { setPortrait(media.matches); setPage(0); };
    media.addEventListener('change',update);
    return () => media.removeEventListener('change',update);
  }, []);
  const perPage = portrait ? 12 : 22;
  const pages = Math.max(1, Math.ceil(roster.length / perPage));
  const current = Math.min(page,pages-1);
  const turn = (delta: number) => setPage((current + delta + pages) % pages);
  const start = useRef(0);
  const rejection = game?.lastError;
  const lastReject = useRef(rejection?.t);
  useEffect(() => {
    if (!rejection || rejection.t === lastReject.current) return;
    lastReject.current = rejection.t;
    if (rejection.proto?.includes('Hero')) {
      setPending(null);
      setError(rejection.msg || '角色选择未成功，请重新选择');
    }
  }, [rejection]);
  useEffect(() => {
    if (!pending) return;
    if (locked || pending === selected) { setPending(null); return; }
    const timer = window.setTimeout(() => {
      setPending(null);
      setError('尚未收到选人结果，请检查房间状态');
    }, 5000);
    return () => window.clearTimeout(timer);
  },[pending, selected, locked]);
  const disabled = !me || locked || busy || pending !== null;
  async function pick(id: number, auto = false) {
    if (disabled) return;
    setError('');
    if (!game) {
      const pool = roster.filter(n => !demo.slice(1).some(p => p.heroId === n));
      const heroId = auto ? pool[Math.floor(Math.random()*pool.length)] : id || selected;
      if (!id) setDemoState(15);
      setDemo([{...demo[0],heroId,heroAffirmed: !id}, ...demo.slice(1)]);
      return;
    }
    setPending(id || 'lock');
    const err = await act(id ? {action:'chooseHero', heroId:id} : {action:'affirmHero', auto});
    if (err) { setPending(null); setError(err); }
  }
  // 没有座位数据或服务端尚未去重时，按快照顺序显示。
  const slots = players.map(p => p.slot);
  const unique = slots.every(n => n != null) && new Set(slots).size === players.length;
  const offset = slots.includes(0) ? 0 : 1;
  const seatOf = (p: Player, i: number) => unique && p.slot != null && p.slot >= offset && p.slot < offset+8
    ? p.slot - offset : i;
  const seats = new Map(players.map((p,i) => [seatOf(p,i),p]));
  const count = Math.max(4,...Array.from(seats.keys(),n => n+1));
  const reduced = useContext(ReducedMotion);
  return <main className={'hero-pick'+(reduced?' reduced':'')} style={{'--pattern':'url('+art('pattern')+')'} as CSSProperties}>
    <div className="hp-stage">
      <div className="hp-seats" style={{'--count': count} as CSSProperties}>
        {Array.from({length:count},(_,i) => {
          const p = seats.get(i);
          const mine = !!p && p.id === me?.id;
          const level = p?.pveLevel ?? (mine && game?.pveRoles?.[String(p.heroId)]?.pveLevel);
          return <Seat key={(p?.id ?? 'empty'+i)+'-'+p?.heroId} index={i} mine={mine} player={phase === 10 || !p ? p : {...p,useAdorn:mine && skinFor(selected,choice) ? choice : p.useAdorn,heroAffirmed:phase === 15 ? !!p.affirmedSkin : p.loadProgress === 100}}
            level={level || undefined} pve={pve}/>;
        })}
      </div>
      <div className="hp-toolbar">
        <button onClick={() => game ? void act({action:'exitRoom',exitType:3}).then(setError) : window.location.assign(playHref('', { preview: true }))}
          disabled={busy}><DoorOpen/>{game ? '退出房间' : '退出预览'}</button>
        {game && (connectionError || error) && <button onClick={() => window.location.assign(gateHref())}>返回大厅</button>}
        <span className="hp-location">{game?.mapName || (game ? '房间 #'+game.roomId : '选人预览')} · {game?.modeName || (pve ? '合作挑战' : '经典对战')}</span>
        {phase !== 10 ? <>
          <strong role="status">{error || connectionError || (phase===15 ? game?.state === 10 ? '已锁定角色 · 可选择皮肤' : '选择皮肤' : '进入对局')}</strong>
          {!game && <button onClick={()=>{setDemo(sample);setDemoState(10);}}>重新选择</button>}
        </> : <>
        <strong role="status">{error || connectionError || (locked ? '已锁定，等待其他玩家' : pending ? '等待确认…' : selected ? '已选择 '+(profile(selected)?.name || me?.heroName || '') : '请选择角色')}</strong>
        <span className="hp-ready">{players.filter(p => p.heroAffirmed).length} / {players.length} 已锁定</span>
        {!game && locked ? <button onClick={() => setDemo(sample)}>重新选择</button> :
          <button disabled={disabled} onClick={() => pick(0,true)} title="随机选择并锁定"><Dices/>随机锁定</button>}
        </>}
      </div>
      {phase !== 10 ? <Preparation choice={choice} choose={setChoice} onPrivateSkin={onPrivateSkin} key={phase+'-'+selected} me={me} game={game} busy={busy} act={act} loading={phase===20}
        advance={skin=>{setDemo(demo.map((p,i)=>({...p,useAdorn:i?p.useAdorn:skin,loadProgress:100})));setDemoState(20);}}/> :
      <div className="hp-tray">
        <div className="hp-pages">
          <button aria-label="上一页" disabled={pages===1} onClick={() => turn(-1)}><ChevronUp/></button>
          <span>{current + 1}/{pages}</span>
          <button aria-label="下一页" disabled={pages===1} onClick={() => turn(1)}><ChevronDown/></button>
        </div>
        <div className="hp-roster" key={current} onTouchStart={e => start.current=e.touches[0].clientX}
          onTouchEnd={e => { const dx=e.changedTouches[0].clientX-start.current; if(Math.abs(dx)>55) turn(dx<0?1:-1); }}>
          {roster.slice(current*perPage,(current+1)*perPage).map(id => {
            const picked = players.findIndex(p => Number(p.heroId) === id);
            const owner = picked < 0 ? -1 : seatOf(players[picked],picked);
            const name = profile(id)?.name || heroes?.find(h => h.id===id)?.name || '角色 '+id;
            const lvl = pve && game?.pveRoles?.[String(id)]?.pveLevel;
            return <button key={id} aria-label={name} title={name} aria-pressed={id===selected}
              style={{'--tint':info(id)?.color || '#ffc954'} as CSSProperties}
              className={'hp-tile'+(name.length>6?' long':'')+(owner>=0 && id!==selected?' taken':'')+(id===pending?' pending':'')}
              disabled={disabled || owner>=0} onClick={() => pick(id)}>
              {profile(id) && <img className="hp-face" src={art('thin'+id)} alt=""/>}
              {lvl ? <small>Lv.{lvl}</small> : null}
              {owner>=0 && <i style={{backgroundColor:colors[owner%4]}}>P{owner+1}</i>}
              <span>{name}</span>
            </button>;
          })}
        </div>
        <button className="hp-confirm" disabled={disabled || !selected} onClick={() => pick(0)}
          style={{'--normal':'url('+art('confirm')+')','--pressed':'url('+art('pressed')+')'} as CSSProperties}>
          <span>{locked?'已锁定':'确定'}</span>
        </button>
      </div>}
    </div>
  </main>;
}
