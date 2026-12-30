import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GamePlayerSnapshot, GameSnapshot } from '../shared/api';
import { assetUrl } from '../shared/config';

import {gait,moveSpeed,initialFacing,travel,type Facing} from '../shared/stride';
import { ReducedMotion } from '../shared/arenaMotion';
const spineCards: Record<number,number> = {
  20001: 20001, 21012: 20001, 20013: 20013, 21013: 20013, 21002: 21002, 21003: 21003,
};

export function CardMotion({ id }: { id: number }) {
  const reduced = React.useContext(ReducedMotion);
  const host = useRef<HTMLSpanElement>(null);
  const art = spineCards[id];
  useEffect(() => {
    const el = host.current;
    if (!el || !art || reduced) return;
    let disposed = false;
    let player: import('@esotericsoftware/spine-player').SpinePlayer | undefined;
    const base = assetUrl(`art/spine/SpineHandCard_130${art}`);
    const timer = window.setTimeout(() => {
      import('@esotericsoftware/spine-player').then(({ SpinePlayer }) => {
        if (disposed) return;
        player = new SpinePlayer(el, {
          skeleton: base + '/skeleton.skel', atlas: base + '/atlas.atlas', animation: 'Idle',
          showControls: false, showLoading: false, interactive: false, alpha: true, preserveDrawingBuffer: false,
          backgroundColor: '#00000000', viewport: { padLeft: 0, padRight: 0, padTop: 0, padBottom: 0 },
          success: () => { if (!disposed) el.classList.add('loaded'); },
          error: () => el.classList.remove('loaded'),
        });
      }).catch(() => el.classList.remove('loaded'));
    }, 140);
    return () => {
      disposed = true;
      clearTimeout(timer);
      player?.dispose();
      el.replaceChildren();
      el.classList.remove('loaded');
    };
  }, [art, reduced]);
  // 巧克力蛋糕和活体书页只有视频版，两个书页 ID 共用一份异画。
  const video = id === 20030 ? 20031 : id;
  if ((video === 20002 || video === 20031) && !reduced) {
    return <video key={video} className="arena-spine" src={assetUrl(`art/cards/${video}.mp4`)}
      muted autoPlay loop playsInline disablePictureInPicture
      onPlaying={e => e.currentTarget.classList.add('loaded')}
      onError={e => e.currentTarget.classList.remove('loaded')} />;
  }
  return art ? <span className="arena-spine" ref={host} /> : null;
}

type Move = GameSnapshot['lastMove'];
type Dice = GameSnapshot['lastDice'];
type Step = { id: number; from: number; to: number; remaining?: number; duration: number; facing?:Facing; turning?:boolean; started?:number; speed?:number };

// A snapshot may be delivered repeatedly. Animate changes only, never replay the initial state.
export function useMotion(players: GamePlayerSnapshot[], move: Move, dice: Dice, scene?: string, myId?: number, history?: GameSnapshot['motionEvents'],speedType?:number) {
  const reduced = React.useContext(ReducedMotion);
  const [step, setStep] = useState<Step | null>(null);
  const [roll, setRoll] = useState<Dice>(null);
  const [spent, setSpent] = useState<number>();
  const seq = history?.at(-1)?.seq ?? 0;
  const previous = useRef({ players, move, dice, scene, seq });
  const timers = useRef(new Set<number>());
  const [headings,setHeadings]=useState<Record<number,Facing>>({});
  const planned=useRef(new Map<number,{face:Facing;to:number;until:number;started:number}>());
  const map=scene?.split('/')[0];
  const until = useRef(0);
  const movingUntil = useRef(0);
  function schedule(delay: number, fn: () => void) {
    const id = window.setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, delay);
    timers.current.add(id);
  }

  const cardTimer = useRef<number | undefined>(undefined);
  const clearSteps = () => {
    timers.current.forEach(id => window.clearTimeout(id));
    timers.current.clear();
    until.current = movingUntil.current = 0;
  };
  useEffect(() => () => {
    clearSteps();
    clearTimeout(cardTimer.current);
  }, []);

  useLayoutEffect(() => {
    const prev = previous.current;
    previous.current = { players, move, dice, scene, seq };
    if (prev.scene !== scene || !scene || reduced || seq < prev.seq) {
      clearSteps();
      planned.current.clear();
      setHeadings({});
      setStep(null);
      setRoll(null);
      setSpent(undefined);
      return;
    }
    // Online snapshots may contain several segments, including a loop back to the start.
    const events = history ? history.filter(e => e.seq > prev.seq) : [{
      dice: JSON.stringify(prev.dice) !== JSON.stringify(dice) ? dice : null,
      move: prev.move !== move && JSON.stringify(prev.move) !== JSON.stringify(move) ? move : null,
    }];
    const now = performance.now();
    let cursor = Math.max(now, until.current);
    let anchor = now >= movingUntil.current;
    for (const event of events) {
      const face = event.dice;
      if (face) {
        schedule(cursor - now, () => {
          setRoll(face);
          setStep(current => current && current.id === face.playerId
            ? { ...current, from: current.to, remaining: face.movePoint ?? face.point }
            : null);
        });
        schedule(cursor - now + 1150, () => setRoll(current => current === face ? null : current));
        cursor += 740;
      }
      const segment = event.move;
      const route = segment?.nodeIds ?? segment?.path;
      if (!route?.length || segment?.playerId == null) continue;
      const id = segment.playerId;
      let from = segment.from ?? prev.players.find(p => p.id === id)?.nodeId;
      if (from == null) continue;
      const speed=moveSpeed(speedType);
      const player=players.find(p=>p.id===id);
      const before=prev.players.find(p=>p.id===id);
      const {addition}=gait(player);
      const remaining=segment.remaining;
      const prior=planned.current.get(id);
      let facing=prior?.to===from?prior.face:initialFacing(map,before,from);
      let started=prior?.to===from && prior.until>=cursor?prior.started:cursor;
      const fallback=Math.max(95, Math.min(230, Math.floor(1550 / route.length)));
      if(anchor){
        setStep({id,from,to:from,duration:fallback,facing,remaining:remaining==null?undefined:remaining+route.length});
      }
      anchor=false;
      for(const [i,to] of route.entries()){
        if(to===from)continue;
        const next=travel(map,from,to,speed,addition);
        const face=next??facing;
        const duration=next?.duration??fallback;
        const left=remaining==null?undefined:remaining+route.length-i-1;
        if(face.mirror!==facing.mirror){
          const turn:Step={id,from,to:from,turning:true,facing:face,duration:1000/(3*speed),
            remaining:left==null?undefined:left+1};
          schedule(cursor-now,()=>setStep(turn));
          cursor+=turn.duration;
        }
        if(face.front!==facing.front || (i===0 && started>=now))started=cursor;
        const frame:Step={id,from,to,facing:face,duration,started,speed:speed*addition,remaining:left};
        schedule(cursor-now,()=>{
          setHeadings(old=>({...old,[id]:face}));
          setStep(frame);
        });
        cursor+=duration;
        facing=face;
        from=to;
      }
      planned.current.set(id,{face:facing,to:from,until:cursor,started});
      const finish = cursor;
      movingUntil.current = finish;
      schedule(finish - now, () => { if (movingUntil.current === finish) setStep(null); });
    }
    until.current = cursor;
    for (const p of players) {
      const before = prev.players.find(old => old.id === p.id);
      if (!before) continue;
      if ((p.isSelf || p.id === myId) && p.cards && before.cards?.length === p.cards.length + 1) {
        const current = p.cards;
        const lost = before.cards.find(c => !current.some(next => next.uniqueId === c.uniqueId));
        if (lost?.cardId) {
          clearTimeout(cardTimer.current);
          setSpent(lost.cardId);
          cardTimer.current = window.setTimeout(() => setSpent(undefined), 780);
        }
      }
    }
  }, [players, move, dice, scene, myId, reduced, history, seq,map,speedType]);
  return { step, roll, spent,headings };
}

const dots = [[4], [0,8], [0,4,8], [0,2,6,8], [0,2,4,6,8], [0,2,3,5,6,8]];
const rotations = ['','rotateY(-90deg)','rotateX(90deg)','rotateX(-90deg)','rotateY(90deg)','rotateY(180deg)'];

export function DiceThrow({ dice }: { dice: NonNullable<Dice> }) {
  const values = dice.vals?.length ? dice.vals : [dice.point || 0];
  return <div className="arena-roll" role="status">
    {values.map((value, i) => value >= 1 && value <= 6 && (
      <div key={i} className="die-box">
        <div className="die" style={{ '--face': rotations[value - 1] || 'rotateY(0deg)' } as React.CSSProperties}>
          {dots.map((spots, face) => <span key={face}>
            {spots.map(k => <i key={k} style={{ gridColumn: k % 3 + 1, gridRow: Math.floor(k / 3) + 1 }} />)}
          </span>)}
        </div>
      </div>
    ))}
    <b>{dice.point || values.reduce((sum, n) => sum + n, 0)} 点{dice.movePoint != null && dice.movePoint !== dice.point && ` · 移动 ${dice.movePoint} 步`}</b>
  </div>;
}

export function StatBurst({ player }: { player: GamePlayerSnapshot }) {
  const prior = useRef(player);
  const [delta,setDelta] = useState<{ text: string; hit: boolean }>();
  useEffect(() => {
    const before = prior.current;
    prior.current = player;
    const changes = (['hp','gold','star'] as const).flatMap((key,i) => {
      const start = before[key], end = player[key];
      if (start == null || end == null || start === end) return [];
      return [`${['HP','金币','★'][i]} ${end > start ? '+' : ''}${end - start}`];
    });
    if (changes.length) setDelta({ text: changes.join(' · '), hit: (player.hp ?? 0) < (before.hp ?? 0) });
  }, [player.hp,player.gold,player.star]);
  return delta ? <span key={delta.text} className={`arena-delta${delta.hit ? ' hit' : ''}`}
    onAnimationEnd={() => setDelta(undefined)}>{delta.text}</span> : null;
}

