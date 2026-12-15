import { BuffStrip } from './Buffs';
import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen, CircleHelp, Coins, Crown, Expand, LocateFixed, MapPin, Menu, MessageSquareText,
  Minimize, Shield, Skull, Smile, Star, Sword, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { useArenaMotion } from '../shared/arenaMotion';
import { BoardHero, canCheer } from './BoardHero';
import sceneLayers from '../shared/sceneLayers.json';
import { assetUrl } from '../shared/config';
import { DiceThrow, StatBurst, useMotion } from './ArenaEffects';
import type { GamePlayerSnapshot, GameSnapshot } from '../shared/api';
import { LAND_ICON_BY_TYPE, type ResolvedBoardNode } from '../shared/boardEngine';
import { heroTitle, type BoardCanvasProps } from './BoardCanvas';
import type { TargetCandidateChip } from './CardDock';

export type ArenaPanel = 'map' | 'players' | 'logs' | 'menu' | 'pending';

interface ArenaProps extends BoardCanvasProps {
  motion: ReturnType<typeof useArenaMotion>;
  round: number;
  dice?: GameSnapshot['lastDice'];
  panel: ArenaPanel | null;
  onPanel: (panel: ArenaPanel | null) => void;
  panelContent: React.ReactNode;
  hasPending: boolean;
  targets: TargetCandidateChip[];
  onTarget: (candidate: TargetCandidateChip) => void;
  message: string;
  children: React.ReactNode;
}

const colors = ['#ff4b50', '#aff337', '#4ca7ff', '#ffbf2d'];
function seatColor(index: number) {
  return { '--seat': colors[index % colors.length] } as React.CSSProperties;
}

function Hero({ player }: { player: GamePlayerSnapshot }) {
  const [missing, setMissing] = useState<number>();
  return player.heroId && player.heroId !== missing
    ? <img data-hero={player.heroId} src={assetUrl(`art/heroes/${player.heroId}.webp`)} alt="" draggable={false} onError={() => setMissing(player.heroId)} />
    : <span className="hero-fallback">P{(player.slot ?? 0) + 1}</span>;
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
        <header><strong>{title}</strong><button type="button" aria-label="关闭" onClick={close}><X /></button></header>
        {children}
      </div>
    </dialog>
  );
}

const titles = { players: '角色详情', logs: '对局记录', map: '地图说明', pending: '回合选择' };

export function MatchArena({
  board, players, monsters, lastMove, dice, curPlayerId: turnId, myPlayerId, manifest, round, isPreviewMode,
  actionableByNode, aiming, selectedNodeIds, selectedUnitIds, onNodeClick, targets, onTarget,
  motion, panel, onPanel, panelContent, hasPending, message, children,
}: ArenaProps) {
  const [wide, setWide] = useState(false);
  const [full, setFull] = useState(Boolean(document.fullscreenElement));
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [inspected, setInspected] = useState<number | null>(null);
  const drag = useRef<{ x: number; y: number; unit: number; moved: boolean } | null>(null);
  const { step, roll, spent } = useMotion(players, lastMove ?? null, dice ?? null, board?.sceneKey, myPlayerId);
  const curPlayerId = step?.id ?? turnId;
  const [emote, setEmote] = useState(0);
  const emoteIndex = useRef(0);
  const detailId = useRef<number | undefined>(undefined);
  function showPlayer(id: number) {
    detailId.current = id;
    onPanel('players');
  }
  useEffect(() => {
    if (panel === 'players' && detailId.current != null) {
      document.querySelector(`.arena-sheet [data-player-id="${detailId.current}"]`)?.scrollIntoView({ block: 'start' });
    }
  }, [panel]);
  const actor = players.find(p => p.id === curPlayerId);
  const me = players.find(p => p.id === myPlayerId);
  const hasEmote = me?.heroId && [101,102,103,104,105,106,107,108,109,110,112,113,114,115,116,117,119,120,124].includes(me.heroId);
  const nodes = board?.nodes ?? [];
  const focus = nodes.find(n => n.id === (step?.to ?? (aiming || emote ? me?.nodeId : actor?.nodeId))) ?? nodes[0];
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
  const firstRound = Math.max(1, round - 4);
  const menu = panel === 'menu';

  function center() {
    drag.current = null;
    setPan({ x: 0, y: 0 });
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
    <div className={`arena ${motion.reduced ? "motion-off" : "motion-on"}${menu ? ' menu-open' : ''}`}>
      {sceneUrl && <div className="arena-edge" style={{ backgroundImage: 'url("' + sceneUrl + '")' }} />}
      <div style={{ '--stride': step ? step.duration + 'ms' : undefined } as React.CSSProperties} className={`arena-stage${step ? ' moving' : ''}${wide ? ' wide' : ''}${aiming ? ' aiming' : ''}`}
        onPointerDown={e => {
          if (e.button !== 0 || !e.isPrimary || !nodes.length) return;
          const unit = e.currentTarget.querySelector('.arena-plane')?.getBoundingClientRect().width;
          if (unit) drag.current = { x: e.clientX - pan.x * unit, y: e.clientY - pan.y * unit, unit, moved: false };
        }}
        onPointerMove={e => {
          const start = drag.current;
          if (!start || !e.isPrimary || !e.buttons) return;
          const x = e.clientX - start.x;
          const y = e.clientY - start.y;
          if (!start.moved && Math.hypot(x - pan.x * start.unit, y - pan.y * start.unit) < 6) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.moved = true;
          const points = nodes.map(project);
          const clamp = (axis: 'x' | 'y', delta: number) => {
            const coords = points.map(point => point[axis]);
            return Math.max(origin[axis] - Math.max(...coords),
              Math.min(origin[axis] - Math.min(...coords), delta / start.unit));
          };
          setPan({ x: clamp('x', x), y: clamp('y', y) });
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
        <div className="arena-plane" style={{ transform: `translate(${pan.x * 100}%, ${pan.y * 100}%)` }}>
          {layer && <img className="arena-scenery" alt="" draggable={false} src={sceneUrl}
            style={{ left: (layer.x - origin.x) * 100 + '%', top: (layer.y - origin.y) * 100 + '%',
              width: layer.w * 100 + '%', height: layer.h * 100 + '%' }} />}
          {nodes.map(node => {
            const pos = project(node);
            const people = players.filter(p => (step?.id === p.id ? step.to : p.nodeId) === node.id);
            const enemy = monsters.find(m => m.nodeId === node.id && (m.hp ?? 1) > 0);
            const action = actionableByNode?.get(node.id);
            const picked = selectedNodeIds?.has(node.id) || people.some(p => selectedUnitIds?.has(p.id)) || (enemy && selectedUnitIds?.has(enemy.id));
            const icon = node.icon || LAND_ICON_BY_TYPE[node.type];
            const caption = `#${node.id} ${node.label}${enemy ? ' · ' + (enemy.name || '怪物') + ' HP ' + enemy.hp : ''}`;
            return (
              <button type="button" key={node.id} aria-label={action?.desc || caption} title={caption}
                className={`arena-tile${action ? ' legal' : ''}${picked ? ' picked' : ''}${node.id === inspected ? ' inspected' : ''}`}
                tabIndex={action ? 0 : -1}
                style={{ left: `calc(var(--step) * ${pos.x - origin.x})`, top: `calc(var(--step) * ${pos.y - origin.y})`, zIndex: Math.round(pos.y * 100) + 5000 }}
                onClick={() => {
                  setInspected(aiming ? null : node.id);
                  onNodeClick?.(node.id);
                }}>
                <span className="arena-disc">
                  {icon ? <img src={assetUrl(`platform-tiles/${icon}.webp`)} alt="" draggable={false} /> : node.label}
                </span>
                {people.map((p, i) => (
                  <span key={p.id} className={`arena-piece${jump && step?.id === p.id ? ' jumping' : ''}${p.id === curPlayerId ? ' current' : ''}`}
                    style={{ ...seatColor(p.slot ?? players.indexOf(p)), ...(step?.id === p.id ? jump : {}), left: `${50 + (i - (people.length - 1) / 2) * 41}%` }}>
                    <BoardHero player={p} moving={step?.id === p.id} cheering={!hasEmote && emote > 0 && p.id === me?.id}>
                      <Hero player={p} />
                    </BoardHero>
                    {!motion.reduced && hasEmote && emote > 0 && p.id === me?.id && <img key={emote} className="arena-emote" src={assetUrl(`art/emotes/${p.heroId === 124 && emote % 2 === 0 ? '124-13' : p.heroId}.webp`)} alt="角色表情" />}
                  </span>
                ))}
                {enemy?.heroId && !people.length && (
                  <span className="arena-creature">
                    <BoardHero player={enemy} moving={false} cheering={false}>{null}</BoardHero>
                  </span>
                )}
                {enemy && <span className="arena-enemy"><Skull size={17} />{enemy.hp}</span>}
                {(action || wide) && <small>#{node.id}</small>}
              </button>
            );
          })}
        </div>
      </div>

      <div className="arena-controls">
        <button className="arena-menu" type="button" aria-label="对局菜单" onClick={() => onPanel('menu')}><Menu /></button>
        <button className="arena-round" type="button" onClick={() => onPanel('logs')}><b>{String(round).padStart(2, '0')}</b> 轮</button>
        <button className="arena-help" type="button" onClick={() => onPanel('map')}>地图说明 <CircleHelp /></button>
      </div>
      <div className="arena-turn" aria-live="polite">
        <div className="arena-track" aria-hidden="true">
          {Array.from({ length: 9 }, (_, i) => firstRound + i).map(n => (
            <span key={n} className={n === round ? 'now' : n < round ? 'past' : ''}>{n === round ? <Crown size={19} /> : n}</span>
          ))}
        </div>
        <strong><MapPin size={14} />{banner}</strong>
      </div>
      <button className="arena-location" type="button" onClick={() => onPanel('map')}>
        <BookOpen /> <span>{board?.mapTitle.split(' (')[0] || '地图加载中'}{isPreviewMode && <small>试玩</small>}</span>
      </button>

      <div className="arena-party">
        {players.map((p, i) => {
          const seat = p.slot ?? i;
          const target = targets.find(t => t.kind === 'unit' && t.id === p.id);
          const name = label(p);
          const star = p.star ?? 0;
          return (
            <button type="button" key={p.id} style={seatColor(seat)}
              className={`arena-person${p.id === curPlayerId ? ' current' : ''}${target ? ' legal' : ''}${target?.picked ? ' picked' : ''}`}
              title={target ? '选择目标 · ' + name : name + ' · 查看角色详情'}
              onClick={() => target ? onTarget(target) : showPlayer(p.id)}>
              <span className="arena-face"><Hero player={p} /></span>
              <StatBurst player={p} />
              <BuffStrip unit={p} />
              <span className="arena-seat">P{seat + 1}</span>
              <span className="arena-hp"><b>{p.hp ?? '?'}</b>/{p.maxHp ?? '?'}</span>
              <span className="arena-name">{p.id === myPlayerId ? '我 · ' : ''}{name}</span>
              <span className="arena-money">
                <Coins /><b>{p.gold ?? 0}</b>
                <span aria-label={`${star} 颗星`}>
                  {star > 3 ? <><Star fill="#ffe24a" />×{star}</> : [1, 2, 3].map(k => <Star key={k} fill={k <= star ? '#ffe24a' : '#686165'} />)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {roll && <DiceThrow key={JSON.stringify(roll)} dice={roll} />}
      {spent && <img className="arena-spent" src={assetUrl(`art/cards/${spent}.webp`)} alt="" />}
      <div className="arena-tools">
        {!motion.reduced && me?.heroId && (hasEmote || canCheer(me.heroId)) &&
          <button type="button" aria-label="本地表情" title="播放角色表情（仅自己可见）" onClick={() => { center(); setEmote(++emoteIndex.current); }}><Smile /></button>}
        <button type="button" aria-label="对局记录" title="对局记录" onClick={() => onPanel('logs')}><MessageSquareText /></button>
        <button type="button" aria-label={wide ? '放大' : '缩小'} title={wide ? '放大' : '缩小'} onClick={() => { center(); setWide(!wide); }}>
          {wide ? <ZoomIn /> : <ZoomOut />}
        </button>
        <button type="button" aria-label="定位行动角色" title="定位行动角色" onClick={center}><LocateFixed /></button>
        {document.fullscreenEnabled && <button type="button" aria-label={full ? '退出全屏' : '全屏'} title={full ? '退出全屏' : '全屏'}
          onClick={() => full ? document.exitFullscreen() : document.documentElement.requestFullscreen()}>
          {full ? <Minimize /> : <Expand />}
        </button>}
      </div>

      {me && <div className="arena-hero">
        <div className="arena-portrait"><Hero player={me} /></div>
        <div className="arena-stats"><span><Sword />{me.attack ?? me.atk ?? '?'}</span><span><Shield />{me.defense ?? me.def ?? '?'}</span></div>
        <button type="button" onClick={() => showPlayer(me.id)}><Star fill="#ffd13c" />角色详情</button>
      </div>}
      {children}

      {hasPending && <button type="button" className="arena-pending" onClick={() => onPanel('pending')}>待处理</button>}
      {board && round > 0 && <div key={`${board.sceneKey}-${round}`} className="arena-announce" role="status">第 {round} 轮 开始！</div>}
      {message ? <div className="arena-message" role="status">{message}</div> : info && (
        <button type="button" className="arena-message" onClick={() => setInspected(null)}>
          #{info.id} · {info.label}　{info.description}
        </button>
      )}

      {menu && <div className="arena-menu-overlay" onClick={() => onPanel(null)}>
        <div onClick={e => e.stopPropagation()}>
          <button type="button" className="xs-btn" onClick={() => onPanel(null)}><X size={16} />返回棋盘</button>
          <label className="arena-motion-setting">
            <span>对局动画 <small>{motion.reduced ? '已关闭' : '已开启'}</small></span>
            <select value={motion.mode} onChange={e => motion.changeMode(e.target.value)}>
              <option value="system">跟随系统</option>
              <option value="on">始终开启</option>
              <option value="off">关闭</option>
            </select>
          </label>
          {panelContent}
        </div>
      </div>}
      {panel && panel !== 'menu' && <Sheet title={titles[panel]} close={() => onPanel(null)}>{panelContent}</Sheet>}
    </div>
  );
}

