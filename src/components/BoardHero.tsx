import { motionKey, ReducedMotion } from '../shared/arenaMotion';
import { useContext, useEffect, useRef, useState } from 'react';
import type { GamePlayerSnapshot } from '../shared/api';
import { assetUrl } from '../shared/config';
import {StrideSprite} from './StrideSprite';
import {gait,strideSet,type Facing} from '../shared/stride';
import { readyArt, skinFor } from '../shared/wardrobe';
import { motionLayout } from '../shared/motionLayout';
import library from '../shared/boardMotion.json';

type Motion = { file: string; ms: number };
const heroes: Record<string, Record<string, Motion>> = library;

export const canCheer = (hero: number) => Boolean(heroes[hero]?.cheer);

export function BoardHero({ player, moving, facing, turning, started, speed, cheering, children }: {
  player: GamePlayerSnapshot;
  moving: boolean;
  facing:Facing;
  turning?:boolean;
  speed:number;
  started?:number;
  cheering: boolean;
  children: React.ReactNode;
}) {
  const reduced = useContext(ReducedMotion);
  const { heroId, hp, star } = player;
  const item = skinFor(heroId,player.useAdorn) ? player.useAdorn : player.standingPainting;
  const key = motionKey(heroId, item);
  const clips = skinFor(heroId, item)?.clips ?? heroes[key];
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

  const {special}=gait(player);
  const strides=strideSet(heroId,item);
  const dir=facing.front?'walk':'walk-back';
  const sheet=strides?.[special?dir+'-special':dir];
  const walking=(moving || special && !turning) && (hp??1)>0;
  const action = hp != null && hp <= 0 ? 'die' : walking ? dir
    : reaction ?? (cheering ? 'cheer' : 'idle');
  const walk = walking && facing.front && heroId ? readyArt(heroId,item).walk : undefined;
  const clip = clips?.[action] ?? clips?.idle;
  const src=walk ?? (clip && assetUrl('art/motion/' + clip.file));
  const layout=motionLayout(src,heroId,item);
  useEffect(()=>{
    if(reduced || !strides)return;
    for(const name of ['walk','walk-back']){
      const next=strides[special?name+'-special':name];
      if(next)new Image().src=assetUrl('art/stride/'+next.file);
    }
  },[strides,special,reduced]);
  const fallback=heroId===130?<img className="arena-motion" data-hero={heroId} data-action="still"
    src={assetUrl('art/motion/' + key + '-still.webp')} alt="" draggable={false}/> : children;
  return <><span className="board-facing" data-facing={facing.mirror?'right':'left'}
    data-turning={turning} data-action={action} data-hero={heroId}>
    {reduced?fallback:walking && sheet && broken!==sheet.file?
      <StrideSprite sheet={sheet} hero={heroId} item={item} mirror={false} started={started??0} speed={speed}
        onError={()=>setBroken(sheet.file)}/>:src && clip && broken!==src?
      <img style={layout} className={layout?'arena-motion frame-aligned':'arena-motion'} data-hero={heroId} data-action={action}
        src={src} alt="" draggable={false} onError={()=>setBroken(src)}/> : fallback}
  </span>
    {burst && <b key={burst.seq} className={'arena-reaction fx-' + burst.kind}
      onAnimationEnd={e => { if (!e.pseudoElement) setBurst(undefined); }}>{burst.text}</b>}
  </>;
}

