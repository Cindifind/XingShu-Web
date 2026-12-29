import { motionKey, ReducedMotion } from '../shared/arenaMotion';
import { useContext, useEffect, useRef, useState } from 'react';
import type { GamePlayerSnapshot } from '../shared/api';
import { assetUrl } from '../shared/config';
import { readyArt, skinFor } from '../shared/wardrobe';
import library from '../shared/boardMotion.json';

type Motion = { file: string; ms: number };
const heroes: Record<string, Record<string, Motion>> = library;

export const canCheer = (hero: number) => Boolean(heroes[hero]?.cheer);

export function BoardHero({ player, moving, forward, cheering, children }: {
  player: Pick<GamePlayerSnapshot, 'heroId' | 'hp' | 'star' | 'useAdorn'>;
  moving: boolean;
  forward?: boolean;
  cheering: boolean;
  children: React.ReactNode;
}) {
  const reduced = useContext(ReducedMotion);
  const { heroId, hp, star } = player;
  const key = motionKey(heroId, player.useAdorn);
  const clips = skinFor(heroId, player.useAdorn)?.clips ?? heroes[key];
  const previous = useRef({ heroId, hp, star });
  const [reaction, setReaction] = useState<string>();
  const [burst, setBurst] = useState<{ kind: string; text: string; seq: number }>();
  const [broken, setBroken] = useState<string>();
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const old = previous.current;
    previous.current = { heroId, hp, star };
    if (old.heroId !== heroId || reduced) {
      clearTimeout(timer.current);
      setReaction(undefined);
      setBurst(undefined);
      return;
    }
    const delta = hp != null && old.hp != null ? hp - old.hp : 0;
    const gainedStar = star != null && old.star != null && star > old.star;
    const action = delta < 0 ? 'hit' : gainedStar ? 'cheer' : '';
    if (delta || gainedStar) {
      const kind = delta < 0 ? 'hit' : delta > 0 ? 'heal' : 'star';
      const text = delta ? (delta > 0 ? '+' : '') + delta : '★';
      setBurst(prev => ({ kind, text, seq: (prev?.seq ?? 0) + 1 }));
    }
    const clip = clips?.[action];
    if (clip) {
      clearTimeout(timer.current);
      setReaction(action);
      timer.current = window.setTimeout(() => setReaction(undefined), clip.ms);
    }
  }, [clips, heroId, hp, star, reduced]);

  const action = hp != null && hp <= 0 ? 'die' : moving ? 'walk-back'
    : reaction ?? (cheering ? 'cheer' : 'idle');
  const walk = moving && forward && heroId ? readyArt(heroId,player.useAdorn).walk : undefined;
  const clip = clips?.[action] ?? clips?.idle;
  if (reduced || !clip || broken === clip.file) {
    if (heroId === 130) return <img className="arena-motion" data-hero={heroId} data-action="still"
      src={assetUrl('art/motion/' + key + '-still.webp')} alt="" draggable={false} />;
    return <>{children}</>;
  }
  return <><img className="arena-motion" data-hero={heroId} data-action={action}
    src={walk ?? assetUrl('art/motion/' + clip.file)} alt="" draggable={false}
    onError={() => setBroken(clip.file)} />
    {burst && <b key={burst.seq} className={'arena-reaction fx-' + burst.kind}
      onAnimationEnd={e => { if (!e.pseudoElement) setBurst(undefined); }}>{burst.text}</b>}
  </>;
}

