import type { CSSProperties } from 'react';
import frames from './motionFrames.json';
import client from './actorLayout.json';

import animation from './actorTimeline.json';

const profiles:Record<string,number[]> = frames;
type Actor = Omit<typeof client.actors[101],'tracks'> & {tracks:Record<number,string>};
const actors:Record<number,Actor> = client.actors;
const states:Record<string,number> = animation.states;
export function actorLayout(hero?:number,item?:number) {
  if (!hero) return;
  return item && actors[item]?.hero===hero ? actors[item] : actors[hero];
}

// BattleShowDirector gets both actors' starting positions from the attack resource.
export function fightLayout(hero?:number,item?:number) {
  const config=actorLayout(hero,item);
  if (!config) return;
  const {x,y,halfHeight}=client.camera;
  return {
    '--base-unit':100/(2*halfHeight)+'cqh',
    '--camera-y':y,
    '--attack-x':config.attack*.001-x,
    '--defense-x':config.defense*.001-x,
  } as CSSProperties;
}

export function motionLayout(src:string|undefined, hero?:number,item?:number,side?:'attack'|'defense') {
  const key=src?.split('/art/').pop() ?? '';
  const data=profiles[key];
  const actor=actorLayout(hero,item);
  if(!data || !actor) return;
  const [width,height,x,y,ms]=data;
  const mirror=side==='attack' ? client.flips.AttackActor : side==='defense' && client.flips.VictimActor;
  const scale=side ? actor.scale[1] : actor.scale[0]*4*(states[key] ?? 1);
  return {
    '--frame-height':`calc(var(--world-unit) * ${height*scale})`,
    '--frame-anchor':(mirror?x/width-1:-x/width)*100+'%',
    '--frame-foot':`calc(var(--world-unit) * ${-y*scale})`,
    '--frame-flip':mirror?-1:1,
    '--frame-duration':ms+'ms',
  } as CSSProperties;
}

export function attackDuration(file?:string){
  return file ? profiles['fight/'+file]?.[4] : undefined;
}

type Offset = {impulse:string;show:boolean;delay:number;speed:number;x:number[][];y:number[][]};
type Cue={start:number;duration:number};
export type MovieCue=Cue & {name:string;bg:boolean;scale:number;order:number};
export type Timeline = {
  file?:string;
  movies?:MovieCue[];
  hud?:Cue[];
  elements?:(Cue & {key:string;state:string})[];
  hits:{time:number;light:Offset;heavy:Offset}[];dodge:number|null};
export const timelines:Record<string,Timeline>=animation.timelines;
export function fightTrack(hero:number|undefined,item:number|undefined,point:number){
  const tracks=actorLayout(hero,item)?.tracks;
  return tracks && timelines[tracks[point] ?? tracks[0]];
}

// Unweighted Unity AnimationCurve keys, stored as time, value, inSlope, outSlope.
export function sample(keys:number[][],time:number){
  if(!keys.length)return 0;
  if(time<=keys[0][0])return keys[0][1];
  for(let i=1;i<keys.length;i++){
    const a=keys[i-1],b=keys[i];
    if(time>b[0])continue;
    const dt=b[0]-a[0],u=(time-a[0])/dt,v=1-u;
    return a[1]*v*v*(1+2*u)+b[1]*u*u*(1+2*v)+dt*u*v*(v*a[3]-u*b[2]);
  }
  return keys[keys.length-1][1];
}

export function applyHit(actor:HTMLElement,track:Timeline,damage:number){
  const start=performance.now();
  let frame=0;
  const update=(now:number)=>{
    const elapsed=Math.max(0,now-start)/1000;
    let x=0,y=0,active=false;
    for(const [i,hit] of track.hits.entries()){
      const age=elapsed-(hit.time-track.hits[0].time);
      if(age<0){active=true;break}
      const curve=damage>=client.threshold?hit.heavy:hit.light;
      const next=track.hits[i+1];
      const t=next?Math.min(age,next.time-hit.time):age;
      const time=Math.min(t,curve.delay)*curve.speed+Math.max(0,t-curve.delay);
      x+=sample(curve.x,time);
      y+=sample(curve.y,time);
      active ||= [curve.x,curve.y].some(keys=>keys.length && time<keys[keys.length-1][0] && t===age);
    }
    actor.style.setProperty('--hit-x',String(x));
    actor.style.setProperty('--hit-y',String(y));
    if(active)frame=requestAnimationFrame(update);
  };
  update(start);
  return ()=>{
    cancelAnimationFrame(frame);
    actor.style.removeProperty('--hit-x');
    actor.style.removeProperty('--hit-y');
  };
}
