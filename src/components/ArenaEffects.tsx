import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GamePlayerSnapshot, GameSnapshot } from '../shared/api';
import { assetUrl } from '../shared/config';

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
type Step = { id: number; from: number; to: number; duration: number };

// A snapshot may be delivered repeatedly. Animate changes only, never replay the initial state.
export function useMotion(players: GamePlayerSnapshot[], move: Move, dice: Dice, scene?: string, myId?: number) {
  const reduced = React.useContext(ReducedMotion);
  const [step, setStep] = useState<Step | null>(null);
  const [roll, setRoll] = useState<Dice>(null);
  const [spent, setSpent] = useState<number>();
  const previous = useRef({ players, move, dice, scene });
  const timers = useRef<number[]>([]);
  const diceTimer = useRef<number | undefined>(undefined);
  const cardTimer = useRef<number | undefined>(undefined);
  const clearSteps = () => timers.current.splice(0).forEach(id => window.clearTimeout(id));
  useEffect(() => () => {
    clearSteps();
    clearTimeout(diceTimer.current);
    clearTimeout(cardTimer.current);
  }, []);

  useLayoutEffect(() => {
    const prev = previous.current;
    previous.current = { players, move, dice, scene };
    if (prev.scene !== scene || !scene || reduced) {
      clearSteps();
      setStep(null);
      setRoll(null);
      setSpent(undefined);
      return;
    }
    const newRoll = dice && JSON.stringify(prev.dice) !== JSON.stringify(dice);
    if (newRoll) {
      clearTimeout(diceTimer.current);
      setRoll(dice);
      diceTimer.current = window.setTimeout(() => setRoll(null), 1230);
    }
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
      if (p.nodeId == null || before.nodeId == null || p.nodeId === before.nodeId || move?.playerId !== p.id) continue;
      const path = move.nodeIds || move.path || [];
      const freshPath = JSON.stringify(prev.move) !== JSON.stringify(move);
      const route = freshPath && path.at(-1) === p.nodeId ? path : [p.nodeId];
      const duration = Math.max(85, Math.min(240, Math.floor(1500 / route.length)));
      const delay = newRoll ? 710 : 0;
      clearSteps();
      let from = before.nodeId;
      setStep({ id: p.id, from, to: from, duration });
      route.forEach((to, index) => {
        const frame = { id: p.id, from, to, duration };
        timers.current.push(window.setTimeout(() => setStep(frame), delay + index * duration));
        from = to;
      });
      timers.current.push(window.setTimeout(() => setStep(null), delay + duration * route.length + 140));
    }
  }, [players, move, dice, scene, myId, reduced]);
  return { step, roll, spent };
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
    <b>{dice.point || values.reduce((sum, n) => sum + n, 0)} 点</b>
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

