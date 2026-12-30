import type { LibraryView } from '../shared/libraryBoard';
import { skinFor, skinCard, readyArt } from '../shared/wardrobe';
import { PveHud } from './PveHud';
import { AudioSettings } from './GameAudio';
import photos from '../shared/hudPhotos.json';
import { BuffStrip } from './Buffs';
import React, { useEffect, useRef, useState } from 'react';
import {
  CircleHelp, Crown, Expand, Ellipsis,
  Minimize, Skull, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { useArenaMotion } from '../shared/arenaMotion';
import {moveSpeed,initialFacing} from '../shared/stride';
import { BoardHero, canCheer } from './BoardHero';
import sceneLayers from '../shared/sceneLayers.json';
import { assetUrl } from '../shared/config';
import { DiceThrow, StatBurst, useMotion } from './ArenaEffects';
import type { GamePlayerSnapshot, GameSnapshot } from '../shared/api';
import { LAND_ICON_BY_TYPE, type ResolvedBoardNode } from '../shared/boardEngine';
import { heroTitle, type BoardCanvasProps } from './BoardCanvas';
import type { TargetCandidateChip } from './CardDock';

import { frameRates, useArenaFrames, useBoardPan, useFrameRate } from '../shared/arenaFrames';

import {PursuitPicker,type Pursuit} from './TargetPicker';
import {MoveArrow} from './MoveArrow';
import {directionPreview,directionTimes} from '../shared/directionPreview';

const hud = (id: string) => assetUrl('art/hud/' + id + '.webp');

export type ArenaPanel = 'map' | 'players' | 'logs' | 'menu' | 'pending';

interface ArenaProps extends BoardCanvasProps {
  pve?: boolean;
  motion: ReturnType<typeof useArenaMotion>;
  round: number;
  movement?: GameSnapshot;
  pursuit?:Pursuit;
  targetFocus?:number;
  moveSn?:number;
  moveBlocked?:boolean;
  dice?: GameSnapshot['lastDice'];
  panel: ArenaPanel | null;
  onPanel: (panel: ArenaPanel | null) => void;
  onPlayer: (id: number) => void;
  panelContent: React.ReactNode;
  hasPending: boolean;
  targets: TargetCandidateChip[];
  onTarget: (candidate: TargetCandidateChip) => void;
  message: string;
  children: React.ReactNode;
}

const profilePhotos: Record<string, string> = photos;
function playerPortrait(p: GamePlayerSnapshot) {
  const id = Number(p.heroId);
  return skinFor(id,p.useAdorn)?.photo || skinFor(id,p.standingPainting)?.photo || profilePhotos[id];
}

const colors = ['#ff4b50', '#aff337', '#4ca7ff', '#ffbf2d'];
function seatColor(index: number) {
  return { '--seat': colors[index % colors.length] } as React.CSSProperties;
}

function Hero({ player }: { player: GamePlayerSnapshot }) {
  const [missing, setMissing] = useState<number>();
  return player.heroId && player.heroId !== missing
    ? <img data-hero={player.heroId} src={skinCard(player.heroId,player.useAdorn) ?? assetUrl(`art/heroes/${player.heroId}.webp`)} alt="" draggable={false} onError={() => setMissing(player.heroId)} />
    : <span className="hero-fallback">P{(player.slot ?? 0) + 1}</span>;
}

function LocalPortrait({player}:{player:GamePlayerSnapshot}) {
  const hero = player.heroId;
  const paint = hero && readyArt(hero,player.useAdorn).paint;
  const [failed,setFailed] = useState<string>();
  if (!paint || paint===failed) return <Hero player={player}/>;
  return <img className="arena-paint" key={paint} src={paint} alt="" draggable={false}
    onError={()=>setFailed(paint)}/>;
}

function project(node: ResolvedBoardNode) {
  // 与场景地砖的两条对角线对齐，保留地图中的相对位置。
  const x = node.gx ?? node.x / 80;
  const y = node.gy ?? node.y / 80;
  return { x: x + y, y: (y - x) * 0.75 };
}

function Sheet({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="arena-sheet" aria-label={title} onCancel={close}
      onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div>
        <header><strong>{title}</strong><button type="button" aria-label="关闭" onClick={close}>{title === titles.players ? <img alt="" src={assetUrl("art/player/quit.webp")} /> : <X />}</button></header>
        {children}
      </div>
    </dialog>
  );
}

const titles = { players: '角色详情', logs: '对局记录', map: '地图说明', pending: '回合选择' };

export function MatchArena({
  pve, pursuit, targetFocus, moveSn, moveBlocked, board, players, monsters, lastMove, dice, movement, curPlayerId: turnId, myPlayerId, manifest, round, isPreviewMode,
  actionableByNode, aiming, selectedNodeIds, selectedUnitIds, onNodeClick, targets, onTarget,
  motion, panel, onPanel, onPlayer, panelContent, hasPending, message, children,
}: ArenaProps) {
  const [wide, setWide] = useState(false);
  const [full, setFull] = useState(Boolean(document.fullscreenElement));
  const { fps, changeFps } = useFrameRate();
  const arena = useArenaFrames(fps);
  const { plane, pan, move, reset } = useBoardPan(fps);
  const [inspected, setInspected] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; unit: number; moved: boolean } | null>(null);
  const { step, roll, spent,headings } = useMotion(players, lastMove ?? null, dice ?? null, board ? board.sceneKey + '/' + movement?.roomId : undefined, myPlayerId, movement?.motionEvents,movement?.speedType);
  function pieceMotion(p:GamePlayerSnapshot){
    const current=step?.id===p.id?step:null;
    const facing=current?.facing??headings[p.id]??initialFacing(board?.sceneKey,p);
    return {moving:!!current && current.from!==current.to,turning:current?.turning,facing,
      started:current?.started,speed:current?.speed??moveSpeed(movement?.speedType)};
  }
  const curPlayerId = step?.id ?? turnId;
  const [emote, setEmote] = useState(0);
  const emoteIndex = useRef(0);
  const actor = players.find(p => p.id === curPlayerId);
  const me = players.find(p => p.id === myPlayerId);
  const hasEmote = me?.heroId && [101,102,103,104,105,106,107,108,109,110,112,113,114,115,116,117,119,120,124].includes(me.heroId);
  const nodes = board?.nodes ?? [];
  const bounds = React.useMemo(()=>{
    const points = (board?.nodes ?? []).map(project);
    const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
    return {x:[Math.min(...xs),Math.max(...xs)],y:[Math.min(...ys),Math.max(...ys)]};
  },[board?.nodes]);
  const seats = React.useMemo(() => players.map((p,i) => ({p,seat:p.slot ?? i}))
    .sort((a,b) => a.seat - b.seat), [players]);
  const [suggest,setSuggest]=useState(()=>{try{return localStorage.getItem('xingshu.roadSuggest')!=='off'}catch{return true}});
  const [hover,setHover]=useState<{root?:number;end?:number}>({});
  const directions = React.useMemo(()=>[...(actionableByNode??[])].filter(([,a])=>a.id.startsWith('@move:')).map(([id])=>id),[actionableByNode]);
  const fromId=me?.nodeId;
  const steps=me && (movement?.moveRemain?.[me.id]??me.moveRemain);
  const preview=React.useMemo(()=>!step && !roll && me && movement && fromId!=null && directions.length
    ? directionPreview(movement,nodes,me,fromId,directions,steps??0,suggest):null,
    [step,roll,me,movement,nodes,fromId,directions,steps,suggest]);
  const timeout=movement && moveSn && ![5,6,10].includes(movement.mode) && preview && directions.length>1
    ? directionTimes[movement.timePlan]:undefined;
  const [seconds,setSeconds]=useState<number>();
  const first=directions[0];
  const choiceRef=useRef(onNodeClick);
  const chosen=useRef(false);
  function selectDirection(id:number){
    if(!choiceRef.current)return;
    chosen.current=true;
    setSeconds(undefined);
    choiceRef.current(id);
  }
  React.useLayoutEffect(()=>{choiceRef.current=moveBlocked?undefined:onNodeClick});
  useEffect(()=>{
    chosen.current=false;
    setHover({});
    setSeconds(timeout);
    if(!timeout)return;
    const deadline=performance.now()+timeout*1000;
    const timer=window.setInterval(()=>{
      if(chosen.current){window.clearInterval(timer);return}
      const left=Math.max(0,Math.ceil((deadline-performance.now())/1000));
      setSeconds(left);
      if(!left){
        window.clearInterval(timer);
        choiceRef.current?.(first);
      }
    },200);
    return ()=>window.clearInterval(timer);
  },[moveSn,timeout,first,fromId]);
  const [cameraTarget,focusTarget]=useState<number>();
  const focus = nodes.find(n => n.id === (step?.to ?? (pursuit?cameraTarget:targetFocus) ?? (preview || aiming || emote ? me?.nodeId : actor?.nodeId))) ?? nodes[0];
  const start = step && nodes.find(n => n.id === step.from);
  const jump = step && start && focus && step.from !== step.to ? {
    '--dx': project(start).x - project(focus).x,
    '--dy': project(start).y - project(focus).y,
  } as React.CSSProperties : undefined;
  const origin = focus ? project(focus) : { x: 0, y: 0 };
  const layer = sceneLayers[board?.sceneKey as keyof typeof sceneLayers];
  const sceneUrl = layer && assetUrl('art/boards/' + layer.file);
  const info = nodes.find(n => n.id === inspected);
  const label = (p: GamePlayerSnapshot) => p.nick || heroTitle(manifest, p.heroId, p.heroName);
  const banner = actor && actor.id === me?.id && !isPreviewMode
    ? '轮到你了' : actor ? label(actor) + '的回合' : '等待行动';
  const showPve = pve || !!movement?.gameMaxProgress || Object.keys(movement?.clues || {}).length > 0
    || Object.keys(movement?.mapMissions || {}).length > 0;
  const firstRound = Math.max(1, round - 4);
  const isLibrary = board?.sceneKey === 'Map_023' && board.layoutMode === 'official_grid';
  const [webgl, setWebgl] = useState(() => {
    try { return localStorage.getItem('xingshu.library.webgl') !== 'off'; } catch { return true; }
  });
  const [failed, setFailed] = useState(false);
  const enableLibrary = !!(isLibrary && webgl && !failed && focus);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof import('../shared/libraryBoard').mountLibrary> | null>(null);
  const view: LibraryView = { focus: focus?.id ?? 0, from:step?.from, pan, fps, reduced:motion.reduced, duration:step?.duration || 380 };
  const viewRef = useRef(view);
  React.useLayoutEffect(() => {
    viewRef.current=view;
    scene.current?.refresh();
  });
  useEffect(() => {
    if (!enableLibrary) return;
    let cancelled=false;
    import('../shared/libraryBoard').then(({mountLibrary})=>{
      if (cancelled || !canvas.current || !plane.current) return;
      scene.current=mountLibrary(canvas.current,plane.current,viewRef,()=>setFailed(true));
    }).catch(error=>{
      if (!cancelled) { console.warn('无法加载三维棋盘',error); setFailed(true); }
    });
    return () => {
      cancelled=true;
      scene.current?.dispose();
      scene.current=null;
    };
  },[enableLibrary, plane]);
  const menu = panel === 'menu';

  function center() {
    drag.current = null;
    reset();
    setInspected(null);
  }

  useEffect(center, [focus?.id, board?.sceneKey, aiming, curPlayerId]);
  useEffect(() => {
    if (!emote) return;
    const timer = window.setTimeout(() => setEmote(0), 2600);
    return () => window.clearTimeout(timer);
  }, [emote]);
  useEffect(() => {
    const change = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  return (
    <div ref={arena} data-fps={fps} className={`arena ${motion.reduced ? "motion-off" : "motion-on"}${menu ? ' menu-open' : ''}`}>
      {sceneUrl && <div className="arena-edge" style={{ backgroundImage: 'url("' + sceneUrl + '")' }} />}
      <div style={{ '--stride': step ? step.duration + 'ms' : undefined } as React.CSSProperties} className={`arena-stage${step ? ' moving' : ''}${wide ? ' wide' : ''}${aiming ? ' aiming' : ''}`}
        onPointerDown={e => {
          if (enableLibrary && !e.isPrimary && e.pointerType === 'touch') { drag.current=null; return; }
          if (e.button !== 0 || !e.isPrimary || !nodes.length) return;
          const unit = e.currentTarget.querySelector('.arena-plane')?.getBoundingClientRect().width;
          if (unit) drag.current = { x: e.clientX - pan.current.x * unit, y: e.clientY - pan.current.y * unit, unit, moved: false };
        }}
        onPointerMove={e => {
          const start = drag.current;
          if (!start || !e.isPrimary || !e.buttons) return;
          const x = e.clientX - start.x;
          const y = e.clientY - start.y;
          if (!start.moved && Math.hypot(x - pan.current.x * start.unit, y - pan.current.y * start.unit) < 6) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.moved = true;
          const clamp = (axis: 'x' | 'y', delta: number) => {
            const [min,max] = bounds[axis];
            return Math.max(origin[axis] - max,Math.min(origin[axis] - min,delta / start.unit));
          };
          move(clamp('x', x), clamp('y', y));
        }}
        onPointerUp={() => {
          if (drag.current && !drag.current.moved) drag.current = null;
        }}
        onPointerCancel={() => { drag.current = null; }}
        onClickCapture={e => {
          if (drag.current?.moved && e.detail) e.stopPropagation();
          else if (e.target === e.currentTarget) setInspected(null);
          drag.current = null;
        }}>
        {enableLibrary && <canvas ref={canvas} className="arena-library" aria-hidden="true"/>}
        <div className="arena-plane" ref={plane}>
          {preview && <svg key={String(enableLibrary)} className="arena-route" viewBox="0 0 1 1" aria-hidden="true">
            {preview.edges.map(({from:a,to:b,roots,ends}) => {
              const dim=hover.root!=null?!roots.has(hover.root):hover.end!=null && !ends.has(hover.end);
              const from = nodes.find(n => n.id === a), to = nodes.find(n => n.id === b);
              if (!from || !to) return null;
              const p = project(from), q = project(to);
              return <line className={dim?"route-muted":undefined} data-from={a} data-to={b} key={a + '/' + b} x1={p.x - origin.x} y1={p.y - origin.y}
                x2={q.x - origin.x} y2={q.y - origin.y} />;
            })}
          </svg>}
          {preview && fromId!=null && directions.map(id=>{
            const a=nodes.find(n=>n.id===fromId),b=nodes.find(n=>n.id===id);
            if(!a || !b)return null;
            const p=project(a),q=project(b);
            return <MoveArrow key={id} from={fromId} to={id} start={{x:p.x-origin.x,y:p.y-origin.y}}
              end={{x:q.x-origin.x,y:q.y-origin.y}} recommended={preview.recommended.has(id)}
              star={preview.star} reduced={motion.reduced} label={'选择方向 #'+id+' '+b.label}
              highlight={on=>setHover(on?{root:id}:{})} choose={()=>selectDirection(id)}/>;
          })}
          {layer && <img className="arena-scenery" alt="" draggable={false} src={sceneUrl}
            style={{ left: (layer.x - origin.x) * 100 + '%', top: (layer.y - origin.y) * 100 + '%',
              width: layer.w * 100 + '%', height: layer.h * 100 + '%' }} />}
          {nodes.map(node => {
            const pos = project(node);
            const projected = enableLibrary ? {
              '--screen-x': `var(--lx${node.id})`, '--screen-y': `var(--ly${node.id})`,
              '--size': `var(--ls${node.id})`,
              '--hop-x': `var(--jx${start?.id ?? node.id})`, '--hop-y': `var(--jy${start?.id ?? node.id})`,
            } as React.CSSProperties : undefined;
            const people = players.filter(p => (step?.id === p.id ? step.to : p.nodeId) === node.id);
            const enemy = monsters.find(m => (step?.id === m.id ? step.to : m.nodeId) === node.id && (m.hp ?? 1) > 0);
            const action = actionableByNode?.get(node.id);
            const picked = selectedNodeIds?.has(node.id) || people.some(p => selectedUnitIds?.has(p.id)) || (enemy && selectedUnitIds?.has(enemy.id));
            const icon = node.icon || LAND_ICON_BY_TYPE[node.type];
            const caption = `#${node.id} ${node.label}${enemy ? ' · ' + (enemy.name || '怪物') + ' HP ' + enemy.hp : ''}`;
            return (
              <button type="button" key={node.id} aria-label={action?.desc || caption} title={caption}
                className={`arena-tile${action?.id.startsWith('@move:') ? ' direction-land' : action ? ' legal' : ''}${picked ? ' picked' : ''}${node.id === inspected ? ' inspected' : ''}`}
                tabIndex={action ? 0 : -1}
                style={{ ...projected, left: `calc(var(--step) * ${pos.x - origin.x})`, top: `calc(var(--step) * ${pos.y - origin.y})`, zIndex: Math.round(pos.y * 100) + 5000 }}
                onPointerEnter={()=>{if(preview?.ends.has(node.id))setHover({end:node.id})}}
                onPointerLeave={()=>{if(preview)setHover({})}}
                onClick={() => {
                  if(action?.id.startsWith('@move:')){
                    if(preview)selectDirection(node.id);
                    return;
                  }
                  setInspected(aiming ? null : node.id);
                  onNodeClick?.(node.id);
                }}>
                {people.some(p=>p.id===curPlayerId) && <span className="arena-beacon" aria-hidden="true" style={seatColor(actor?.slot ?? 0)}><i/></span>}
                <span className="arena-disc">
                  {icon ? <img src={assetUrl(`platform-tiles/${icon}.webp`)} alt="" draggable={false} /> : node.label}
                </span>
                {!!movement?.shadowTiles?.[node.id]?.length && <span className="arena-shadow-mark">
                  影{movement.shadowTiles[node.id].length > 1 ? ' ×' + movement.shadowTiles[node.id].length : ''}
                </span>}
                {preview?.ends.has(node.id) && <span className="route-stop" aria-hidden="true"/>}
                {preview?.upgrades.has(node.id) && <span className="arena-end">★ 可升星</span>}
                {people.map((p, i) => (
                  <span key={p.id} data-land={node.id} data-index={i+1} data-count={people.length}
                    data-hero-id={p.heroId} data-skin-id={skinFor(p.heroId,p.useAdorn)?p.useAdorn:p.standingPainting}
                    className={`arena-piece${jump && step?.id === p.id ? ' jumping' : ''}${p.id === curPlayerId ? ' current' : ''}`}
                    style={{ ...seatColor(p.slot ?? players.indexOf(p)), ...(step?.id === p.id ? jump : {}),
                      zIndex:p.id===curPlayerId?2:1,
                      left: `${50 + (i - (people.length - 1) / 2) * 46}%` }}>
                    <BoardHero player={p} {...pieceMotion(p)} cheering={!hasEmote && emote > 0 && p.id === me?.id}>
                      <Hero player={p} />
                    </BoardHero>
                    {step?.id === p.id && step.remaining != null ? <span className="arena-left">剩 {step.remaining} 步</span>
                      : preview && me?.id === p.id && steps != null && steps>0 && <span className="arena-left">剩 {steps} 步</span>}
                    {!motion.reduced && hasEmote && emote > 0 && p.id === me?.id && <img key={emote} className="arena-emote" src={assetUrl(`art/emotes/${p.heroId === 124 && emote % 2 === 0 ? '124-13' : p.heroId}.webp`)} alt="角色表情" />}
                  </span>
                ))}
                {enemy?.heroId && !people.length && (
                  <span className={'arena-creature'+(jump && step?.id===enemy.id?' jumping':'')} style={step?.id===enemy.id?jump:undefined}>
                    <BoardHero player={enemy} {...pieceMotion(enemy)} cheering={false}>{null}</BoardHero>
                  </span>
                )}
                {enemy && <span className="arena-enemy"><Skull size={17} />{enemy.hp}</span>}
                {((action && !action.id.startsWith('@move:')) || wide) && <small>#{node.id}</small>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="arena-controls">
        <button className="arena-menu" type="button" aria-label="对局菜单" onClick={() => onPanel('menu')}><img src={hud('menu')} alt=""/></button>
        <button className="arena-round" type="button" onClick={() => onPanel('logs')}><b>{String(round).padStart(2, '0')}</b> 轮 <Ellipsis /></button>
        <button className="arena-help" type="button" onClick={() => onPanel('map')}>地图说明 <CircleHelp /></button>
      </div>
      {movement && showPve ?
        <PveHud game={movement} banner={banner} /> : <>
          <div className="arena-turn" aria-live="polite">
            <div className="arena-track" aria-hidden="true">
              {Array.from({ length: 9 }, (_, i) => firstRound + i).map(n => (
                <span key={n} className={n === round ? 'now' : n < round ? 'past' : ''}>{n === round ? <Crown size={19} /> : n}</span>
              ))}
            </div>
            <strong key={curPlayerId}><img src={hud('turn')} alt=""/>{banner}</strong>
          </div>
          <button className="arena-location" type="button" onClick={() => onPanel('map')}>
            <img src={hud('map')} alt=""/> <span>{board?.mapTitle.split(' (')[0] || '地图加载中'}{isPreviewMode && <small>试玩</small>}</span>
          </button>

      </>}
      <div className="arena-party">
        {seats.map(({p,seat}) => {
          const target = targets.find(t => t.kind === 'unit' && t.id === p.id);
          const name = label(p);
          const star = p.star ?? 0;
          const photo = playerPortrait(p);
          return (
            <button type="button" key={p.id} style={seatColor(seat)}
              className={`arena-person${p.id === curPlayerId ? ' current' : ''}${target ? ' legal' : ''}${target?.picked ? ' picked' : ''}`}
              title={target ? '选择目标 · ' + name : name + ' · 查看角色详情'}
              onClick={() => target ? onTarget(target) : onPlayer(p.id)}>
              <span className="arena-face">
                {photo ? <img className="arena-profile-photo" src={hud(photo)} alt="" draggable={false}/> : <Hero player={p}/>}
              </span>
              <StatBurst player={p} />
              <BuffStrip unit={p} />
              <span className="arena-seat" aria-label={`第${seat+1}位`}>{['1st','2nd','3rd','4th'][seat] ?? seat+1}</span>
              <span className="arena-hp"><b>{p.hp ?? '?'}</b>/{p.maxHp ?? '?'}</span>
              <span className="arena-name" style={{backgroundImage:`url(${hud('name')})`}}>{name}</span>
              <span className="arena-money" style={{borderImageSource:`url(${hud('bar')})`}}>
                <i className="arena-bar-fill" style={{maskImage:`url(${hud('dots-0')})`}}/>
                <i className="arena-bar-edge" style={{borderImageSource:`url(${hud('bar-edge')})`}}/>
                <img src={assetUrl('art/market/coin.webp')} alt="星币"/><b>{p.gold ?? 0}</b>
                <span aria-label={`${star} 颗星`}>
                  {[1, 2, 3].map(k => <img key={k} src={hud(k <= star ? 'star-'+(seat%4) : 'star-empty')} alt=""/>)}
                  {star > 3 && <b>×{star}</b>}
                </span>
              </span>
              {target && <img className="arena-select" src={hud('select')} alt=""/>}
            </button>
          );
        })}
      </div>

      {roll && <DiceThrow key={JSON.stringify(roll)} dice={roll} />}
      {spent && <img className="arena-spent" src={assetUrl(`art/cards/${spent}.webp`)} alt="" />}
      <div className="arena-tools">
        {!motion.reduced && me?.heroId && (hasEmote || canCheer(me.heroId)) &&
          <button type="button" aria-label="本地表情" title="播放角色表情（仅自己可见）" onClick={() => { center(); setEmote(++emoteIndex.current); }}><img src={hud('emote')} alt=""/></button>}
        <button type="button" aria-label="对局记录" title="对局记录" onClick={() => onPanel('logs')}><img src={hud('log')} alt=""/></button>
        <button type="button" aria-label={wide ? '放大' : '缩小'} title={wide ? '放大' : '缩小'} onClick={() => { center(); setWide(!wide); }}>
          {wide ? <ZoomIn /> : <ZoomOut />}
        </button>
        <button type="button" aria-label="定位行动角色" title="定位行动角色" onClick={center}><img src={hud('locate')} alt=""/></button>
        {document.fullscreenEnabled && <button type="button" aria-label={full ? '退出全屏' : '全屏'} title={full ? '退出全屏' : '全屏'}
          onClick={() => full ? document.exitFullscreen() : document.documentElement.requestFullscreen()}>
          {full ? <Minimize /> : <Expand />}
        </button>}
      </div>

      {me && <div className="arena-hero">
        <img className="arena-base" src={hud('base')} alt=""/><div className="arena-portrait"><LocalPortrait player={me} /></div>
        <div className="arena-stats" style={{backgroundImage:`url(${hud('stats')})`}}><span><img src={assetUrl('art/player/attack.webp')} alt="攻击"/>{me.attack ?? me.atk ?? '?'}</span><span><img src={assetUrl('art/player/defense.webp')} alt="防御"/>{me.defense ?? me.def ?? '?'}</span></div>
        <button type="button" onClick={() => onPlayer(me.id)}><img src={hud('medal')} alt=""/>{pve?'查看筹码':'角色详情'}</button>
      </div>}
      {children}
      {pursuit && movement && me && !step && !roll && <PursuitPicker key={pursuit.sn}
        game={movement} me={me.id} action={pursuit} focus={focusTarget}/>}

      {hasPending && <button type="button" className="arena-pending" onClick={() => onPanel('pending')}>待处理</button>}
      {board && round > 0 && <div key={`${board.sceneKey}-${round}`} className="arena-announce" style={{backgroundImage:`url(${hud('banner')})`}} role="status">第 {round} 轮 开始！</div>}
      {message ? <div className="arena-message" role="status">{message}</div> : preview && directions.length>1 ?
        <div className="arena-message move-hint" role="status">
          {preview.recommended.size?'金色箭头可通往升星点':'点击箭头选择方向'}
          {timeout && seconds?' · '+seconds+' 秒后自动选 #'+first:''}
        </div> : info && (
        <button type="button" className="arena-message" onClick={() => setInspected(null)}>
          #{info.id} · {info.label}　{info.description}
        </button>
      )}

      {menu && <div className="arena-menu-overlay" onClick={() => onPanel(null)}>
        <div onClick={e => e.stopPropagation()}>
          <button type="button" className="xs-btn" onClick={() => onPanel(null)}><X size={16} />返回棋盘</button>
          <label className="arena-motion-setting">
            <span>升星路线推荐</span>
            <select value={suggest?'on':'off'} onChange={e=>{
              setSuggest(e.target.value==='on');
              try{localStorage.setItem('xingshu.roadSuggest',e.target.value)}catch{/* Session only */}
            }}><option value="on">开启</option><option value="off">关闭</option></select>
          </label>
          <label className="arena-motion-setting">
            <span>对局动画 <small>{motion.reduced ? '已关闭' : '已开启'}</small></span>
            <select value={motion.mode} onChange={e => motion.changeMode(e.target.value)}>
              <option value="system">跟随系统</option>
              <option value="on">始终开启</option>
              <option value="off">关闭</option>
            </select>
          </label>
          {isLibrary && <label className="arena-motion-setting">
            <span>图书馆地图 <small>{failed ? '三维加载失败，已回退' : '仅影响棋盘显示'}</small></span>
            <select value={webgl && !failed ? 'on' : 'off'} onChange={e=>{
              const value=e.target.value;
              setFailed(false); setWebgl(value==='on'); center();
              try { localStorage.setItem('xingshu.library.webgl',value); } catch { /* Session only */ }
            }}>
              <option value="on">三维 WebGL2</option><option value="off">平面地图</option>
            </select>
          </label>}
          <AudioSettings />
          <fieldset className="arena-fps">
            <legend>界面帧率上限</legend>
            <div>{frameRates.map(rate => <button type="button" key={rate}
              aria-pressed={fps === rate} onClick={() => changeFps(rate)}>{rate} FPS</button>)}</div>
            <small>控制地图拖动和界面动效。实际帧率受设备和屏幕刷新率限制。</small>
          </fieldset>
          {panelContent}
        </div>
      </div>}
      {panel && panel !== 'menu' && !(panel === 'pending' && (step || roll)) && <Sheet title={titles[panel]} close={() => onPanel(null)}>{panelContent}</Sheet>}
    </div>
  );
}

