import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Flag, Search, X } from 'lucide-react';
import type { GameSnapshot, PveObjective } from '../shared/api';
import { assetUrl } from '../shared/config';
import data from '../shared/pveHud.json';
import chips from '../shared/chipIcons.json';
import '../styles/pveHud.css';

type Definition = { title: string; total: number; reward: string; failure: string };
const missions: Record<string, Definition> = data.missions;
const clues: Record<string, Definition> = data.clues;
const events: Record<number, { title: string; desc: string; at: number }> = data.events;
const schedules: Record<string, { limit: number; ids: number[] }> = data.schedules;
const voteNames: Record<number, string> = data.votes;
const relics: Record<number, { name: string }> = chips;
const hud = (key: string) => assetUrl('art/hud/' + key + '.webp');

function Objective({id, row, def}: {id: string; row: PveObjective; def?: Definition}) {
  const state = row.missionState ?? row.state;
  const total = def?.total;
  // 客户端的 TargetNum 是剩余量。protobuf 省略的零值与缺少整个目标区分处理。
  const target = row.targets?.[0];
  const count = total && (target || state === 2)
    ? Math.max(0, Math.min(total, total - (state === 2 ? 0 : target?.targetNum ?? 0))) : null;
  return <article className={'pve-objective state-' + state}>
    <div><b>{state === 2 && <Check size={16} />}{def?.title || '目标 #' + id}</b>
      <em>{state === 4 ? '失败' : state === 2 ? '已完成' : count != null ? count + ' / ' + total : '进行中'}</em>
    </div>
    {count != null && total && <progress max={total} value={count} />}
    {def?.reward && <p>奖励　{def.reward}</p>}
    {def?.failure && <p className="pve-failure">失败　{def.failure}</p>}
  </article>;
}

export function PveHud({game, banner}: {game: GameSnapshot; banner: string}) {
  const [open, setOpen] = useState<'tasks' | 'events' | null>(null);
  const [focus, setFocus] = useState<number>();
  const schedule = schedules[game.mapId + '/' + (game.difficulty ?? 0)];
  const progress = game.gameProgress ?? 0;
  // 原版按难度 ProgressLimit 建轨。gameMaxProgress 是本局已到达的最高进度，回退后仍保留。
  const limit = schedule?.limit;
  const max = limit || Math.max(9, progress, game.gameMaxProgress || 0);
  const start = Math.max(1, Math.min(progress - 3, max - 8));
  const delayed = game.delayProgressMapEvent || {};
  const recent = game.lastMapEvent;
  const timeline = [...new Set([...(schedule?.ids || []), ...Object.keys(delayed).map(Number)])]
    .map(id => ({id, at: delayed[id] ?? events[id]?.at}))
    .filter(e => e.at > 0 && e.at <= max && events[e.id]).sort((a,b) => a.at - b.at);
  const tasks = Object.entries(game.mapMissions || {}).filter(([,r]) => r.missionState !== 3);
  const hints = Object.entries(game.clues || {});
  const rows = hints.length ? hints : tasks;
  const done = Math.max(hints.length ? game.clueNum || 0 : 0,
    rows.filter(([,v]) => (v.state ?? v.missionState) === 2).length);
  const showEvents = (at?: number) => { setFocus(at); setOpen('events'); };
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  const camp = game.voteCamp && voteNames[game.voteCamp];
  const shown = timeline.filter(e => !focus || e.at === focus);
  return <>
    <div className="arena-turn">
      <div className="arena-track pve-track">
        {Array.from({length: Math.min(max, 9)}, (_,i) => start + i).map(n => {
          const names = n < (game.gameMaxProgress ?? progress) ? [] : timeline.filter(e => e.at === n).map(e => events[e.id].title);
          return <button type="button" key={n} className={n === progress ? 'now' : n < progress ? 'past' : ''}
            title={'进度 ' + n + ' ' + names.join('、')} aria-label={'进度 ' + n + ' ' + names.join('、')}
            onClick={() => showEvents(names.length ? n : undefined)}>
            {names.length ? <Flag size="1em" fill="currentColor" /> : n}</button>;
        })}
      </div>
      <strong><img src={hud('turn')} alt=""/>{banner} · {limit ? progress + '/' + limit : '进度 ' + progress}</strong>
    </div>
    <button className="arena-location" type="button" aria-expanded={!!open} onClick={() => setOpen(open ? null : 'tasks')}>
      <img src={hud('map')} alt=""/><span>{hints.length ? '线索' : '任务'}　{rows.length ? done + '/' + rows.length : '与事件'}</span>
    </button>
    {recent && events[recent] && !open ? <button className="pve-recent" key={recent} onClick={() => showEvents()}>
      <Flag size={14} />{events[recent].title}</button> : null}
    {open && <aside className="pve-sheet" aria-label="地图任务与事件">
      <header><b>{game.mapName || '地图进度'}</b><button aria-label="关闭任务面板" onClick={() => setOpen(null)}><X size={20}/></button></header>
      <nav>
        <button aria-pressed={open === 'tasks'} onClick={() => setOpen('tasks')}>任务与线索</button>
        <button aria-pressed={open === 'events'} onClick={() => showEvents()}>地图事件</button>
      </nav>
      <div className="pve-list">
        <div className="pve-readout">
          <span>轮次 <b>{game.round || '—'}</b></span>
          <span>进度 <b>{game.gameProgress ?? '—'}{limit ? '/' + limit : ''}</b></span>
          <span>最高 <b>{game.gameMaxProgress ?? '—'}</b></span>
        </div>
        {open === 'tasks' ? <>
          {hints.length > 0 && <>
            <h4><Search size={16}/> 线索　{done}/{hints.length}</h4>
            {hints.map(([id,row]) => <Objective key={id} id={id} row={row} def={clues[id]} />)}
            {game.mapId === 82016 && <details><summary>线索奖励与揭露条件</summary><p>{data.clueTip}</p></details>}
          </>}
          {tasks.length > 0 && <h4><Flag size={16}/> 地图任务</h4>}
          {tasks.map(([id,row]) => <Objective key={id} id={id} row={row} def={missions[id]} />)}
          {camp && <article><b>投票结果 · {camp}</b>
            {game.players.map(p => {
              const point = game.votePoints?.[p.id] || game.votes?.[p.id]?.point;
              return point ? <p key={p.id}>{p.nick}　{point} 点</p> : null;
            })}
          </article>}
          {!tasks.length && !hints.length && <p>暂无已接取的任务</p>}
          <button className="pve-link" onClick={() => showEvents()}>查看地图事件 ›</button>
        </> : <>
          {!focus && recent && events[recent] ? <article><b>最近触发 · {events[recent].title}</b><p>{events[recent].desc}</p></article> : null}
          {shown.map(({id,at}) => <article key={id} className={at === progress ? 'current' : ''}>
            <b>进度 {at}　{events[id].title}</b><p>{events[id].desc}</p>
          </article>)}
          {!shown.length && !recent && <p>暂无已公布的进度事件</p>}
          {focus && <button className="pve-link" onClick={() => showEvents()}>全部事件 ›</button>}
        </>}
      </div>
    </aside>}
  </>;
}

export function PveVote({game, busy, onAct}: {game: GameSnapshot; busy: boolean; onAct: (body: Record<string, unknown>) => void}) {
  const [hidden, setHidden] = useState<number>();
  const me = game.myPlayerId;
  const action = game.pending?.find(a => a.name === 'VoteC2S' && a.playerId === me && a.sn);
  const ids = game.voteIds;
  if (!action || game.voteCamp || !ids?.length || action.sn !== game.voteSn) return null;
  const mine = game.votes?.[me];
  const choice = mine?.selectId;
  const send = (name: string, id: number) => onAct({action: name, expectedSn: action.sn, selectId: id});
  if (hidden === action.sn) return <button className="rc-pill" onClick={() => setHidden(undefined)}>查看投票</button>;
  return createPortal(<div className="rc-shade">
    <section className="rc-panel pve-vote" role="dialog" aria-label="队伍投票">
      <button className="rc-hide" onClick={() => setHidden(action.sn)}>收起</button>
      <small>{game.mapName}</small><h2>队伍投票</h2>
      <p>{mine?.affirm ? '已确认，等待队友投票' : '选择后可改选，确认后锁定'}</p>
      <div className="pve-options">{ids.map(id =>
        <button key={id} aria-pressed={id === choice} disabled={busy || mine?.affirm} onClick={() => send('voteSelect', id)}>
          <b>{voteNames[id] || relics[id]?.name || '选项 #' + id}</b>
          {voteNames[id] && <span>{Object.values(events).find(e => e.at === id)?.desc}</span>}
          {game.players.filter(p => game.votes?.[p.id]?.selectId === id).map(p =>
            <span key={p.id}>{p.id === me ? '我' : p.nick} {game.votes?.[p.id]?.affirm ? '✓' : ''}
              {game.votePoints?.[p.id] ? ' · ' + game.votePoints[p.id] + ' 点' : ''}</span>)}
        </button>)}</div>
      <button className="rc-confirm" disabled={busy || mine?.affirm || !choice || !ids.includes(choice)}
        onClick={() => choice && send('voteConfirm', choice)}>确认投票</button>
    </section>
  </div>, document.body);
}
