import {useLayoutEffect,useRef} from 'react';
import {ImprovedNoise} from 'three/examples/jsm/math/ImprovedNoise.js';
import data from './fightCamera.json';
import chainData from './chainCamera.json';
import {timelines} from './motionLayout';
import {threshold} from './actorLayout.json';
import {actorLayout,sample,type Timeline} from './motionLayout';

type Move={actor:string;time:number;length:number;curves:number[][][]};
type Step={lens?:{start:number;size:number;x:number;y:number};moves:Move[];duration:number;index?:number;start?:number;blend?:number};
type Shake=typeof data.shakes[keyof typeof data.shakes];
const steps:Record<string,Step>=data.steps;
const shakes:Record<string,Shake>=data.shakes;
const {cameras,sources}=data;
const {BattleStep_ExHit:fly,BattleStep_Draw:draw,BattleStep_SoloWin:solo}=data.steps;
const kill=Object.values(shakes).find(s=>s.name===Object.values(data.kills)[0]);
const noise=new ImprovedNoise();
const damp=(age:number,duration:number)=>duration>0?1-Math.pow(.01,age/duration):1;
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const ease=(x:number)=>x*x*(3-2*x);
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;

function envelope(s:Shake,t:number){
  if(t<0)return 0;
  if(t<s.attack)return damp(t,s.attack);
  t-=s.attack+s.sustain;
  return t<0?1:t<s.decay?1-damp(t,s.decay):0;
}

// Each source cancels its previous impulse. Cinemachine randomizes each phase once.
function impulse(s:Shake,age:number,phases:number[],rigX:number[],listener:number){
  const delta=[0,0];
  sources.forEach(({parent,x,speed},i)=>{
    const source=cameras.findIndex(c=>c.name===parent);
    const t=age-Math.abs(rigX[source]+x-rigX[listener])/speed;
    const gain=s.amplitude*envelope(s,t);
    if(!gain)return;
    for(const [axis,frequency,amplitude,constant] of s.position){
      const u=frequency*(phases[i]+t*s.frequency);
      delta[axis]+=gain*amplitude*(constant?Math.cos(2*Math.PI*u)*.5:noise.noise(u,0,0)*.5);
    }
  });
  return delta;
}

function move(step:Step|undefined,t:number,attack:boolean,axis=0){
  if(!step||t<0)return 0;
  return step.moves.reduce((sum,m)=>sum+((m.actor==='AttackActor')===attack && t>=m.time
    ?sample(m.curves[axis],Math.min(t-m.time,m.length)):0),0);
}

const chainNames:Record<number,string>=chainData.skins;
const chainOrigins:Record<number,number>=chainData.positions;
const chainClips:Record<string,(typeof chainData.tracks)[keyof typeof chainData.tracks]>=chainData.tracks;
export function chainClip(hero?:number,item?:number){
  const name=hero && (chainNames[item||0] || chainNames[hero]);
  if(!name || !chainClips[name])return;
  return {clip:chainClips[name],track:timelines[name]};
}
type Options={
  chain?:ReturnType<typeof chainClip>;chainDamage:number;
  hero?:number;item?:number;track?:Timeline;duration:number;damage:number;
  detach:boolean;approach:boolean;ended:boolean;dead:boolean;avoided:boolean;disabled:boolean;
};
export function useFightCamera({hero,item,track,chain,chainDamage,duration,damage,detach,approach,ended,dead,avoided,disabled}:Options){
  const ref=useRef<HTMLDivElement>(null);
  const clock=useRef({detach:Infinity,approach:Infinity,strike:Infinity});
  const config=actorLayout(hero,item);
  useLayoutEffect(()=>{
    const stage=ref.current;
    const time=clock.current;
    if(disabled||!config||!stage){
      time.detach=time.approach=time.strike=Infinity;
      return;
    }
    const now=performance.now()/1000;
    const away=steps[config.detach],near=steps[config.approach];
    if(detach && !isFinite(time.detach))time.detach=now;
    if(approach && !isFinite(time.approach)){
      time.approach=now;
      if(!isFinite(time.detach))time.detach=now-(away?.duration??0);
    }
    if(!ended)time.strike=Infinity;
    if(ended && !isFinite(time.strike))time.strike=now;
    const main=avoided?[]:(track?.hits??[]).map(h=>({at:h.time,...(damage>=threshold?h.heavy:h.light)}));
    const offset=duration/1000;
    const follow=(chain?.track.hits??[]).map(h=>({at:offset+h.time,...(chainDamage>=threshold?h.heavy:h.light)}));
    const events=[...main,...follow];
    const lethal=dead?(chain?follow:main).find(h=>h.show):undefined;
    const launch=lethal?lethal.at+lethal.delay:Infinity;
    const end=offset+(chain?.clip.duration??0);
    const result=lethal?Math.max(end,launch+fly.duration):end;
    const impulses=events.map(h=>({at:h.at,asset:shakes[h.impulse]})).filter(e=>e.asset);
    if(lethal&&kill)impulses.push({at:launch+fly.kill,asset:kill});
    impulses.sort((a,b)=>a.at-b.at);
    const phases=impulses.map(()=>sources.map(()=>Math.random()*2000-1000));
    const rigX=cameras.map(c=>c.x);
    let followY=data.target;
    const initial=cameras[0];
    const defender=stage.querySelector<HTMLElement>('.fight-defense .fight-actor');
    const attackX=config.attack*.001,defenseX=config.defense*.001;
    stage.style.setProperty('--ortho-unit',String(50/initial.size));
    const root=stage;
    let previous=now,frame=0;
    const properties=['--cam-zoom','--cam-x','--cam-y','--move-a','--move-b','--fly-y','--chain-x','--chain-y'];
    function tick(ms:number){
      const t=ms/1000,dt=Math.max(0,t-previous);
      previous=t;
      const a=t-time.approach,b=t-time.detach,r=t-time.strike;
      const lens=near?.lens && a>=near.lens.start ? near.lens : undefined;
      const ax=move(away,b,true)+move(near,a,true);
      const bx=move(away,b,false)+move(near,a,false)+move(fly,r-launch,false);
      const by=move(fly,r-launch,false,1);
      const recoil=Number(defender?.style.getPropertyValue('--hit-x')||0);
      const attacker=attackX+ax,victim=defenseX+bx+recoil;
      // AttackCamTarget and DrawGroup (equal weights). The other two rigs are fixed.
      for(const j of [1,2,4]){
        const c=cameras[j];
        const offset=j===1 && lens?lens.x:c.offset;
        const target=(j===2?(attacker+victim)/2:attacker)+offset;
        const weight=dt===0?1:damp(dt,c.damping);
        rigX[j]=mix(rigX[j],target,weight);
        if(j===1)followY=mix(followY,data.target+(lens?.y??0),weight);
      }
      let size=initial.size,x=initial.x,y=initial.y,listener=0;
      function blend(step:Step|undefined,elapsed:number){
        if(step?.index==null || elapsed<step.start!)return;
        listener=step.index;
        const w=step.blend?ease(clamp((elapsed-step.start!)/step.blend)):1;
        const c=cameras[listener];
        size=mix(size,listener===1 && lens?lens.size:c.size,w);
        x=mix(x,rigX[listener],w);
        y=mix(y,listener===1?followY:c.y,w);
      }
      blend(near,a);
      const elapsed=r-offset;
      let chainX=chainOrigins[item||0]??chainOrigins[hero||0]??0,chainY=0;
      let chainLens=false;
      if(chain && elapsed>=0){
        const {lens,moves}=chain.clip;
        for(const m of moves)if(elapsed>=m.start){
          chainX+=sample(m.x,elapsed-m.start);
          chainY+=sample(m.y,elapsed-m.start);
        }
        // PKTempCamera follows the fixed SceneCamLock, independent of either combatant.
        const w=ease(clamp((elapsed-lens.start)/chainData.blend))*
          (1-ease(clamp((elapsed-lens.end)/chainData.blend)));
        chainLens=w>0;
        size=mix(size,lens.size,w);x=mix(x,lens.x,w);y=mix(y,lens.y,w);
      }
      if(lethal)blend(fly,r-launch);
      blend(lethal?solo:draw,r-result);
      if(lethal && r>=result && !root.dataset.solo){
        root.dataset.solo='true';
        root.dispatchEvent(new Event('fightwin'));
      }
      let index=impulses.length-1;
      while(index>=0 && impulses[index].at>r)index--;
      // BattleDrawCamera has no ImpulseListener.
      if(index>=0 && listener!==2){
        const e=impulses[index];
        const [dx,dy]=impulse(e.asset,r-e.at,phases[index],rigX,listener);
        x+=dx;y+=dy;
      }
      const values=[initial.size/size,initial.x-x,y-initial.y,ax,bx,by,chainX,chainY];
      properties.forEach((key,i)=>root.style.setProperty(key,String(values[i])));
      const activeCamera=chainLens?'BattleChainCamera':cameras[listener].name;
      if(root.dataset.camera!==activeCamera)root.dataset.camera=activeCamera;
      if(ended && r>=result+(lethal?solo:draw).duration && r>=2.15)root.dataset.playbackComplete='true';
      if((isFinite(b)&&b<(away?.duration??0)) || (isFinite(a)&&a<(near?.duration??0)) ||
         (ended && !root.dataset.playbackComplete))frame=requestAnimationFrame(tick);
    }
    tick(now*1000);
    return ()=>{
      cancelAnimationFrame(frame);
      properties.forEach(key=>stage.style.removeProperty(key));
      stage.style.removeProperty('--ortho-unit');
      delete stage.dataset.playbackComplete;
      delete stage.dataset.camera;
      delete stage.dataset.solo;
    };
  },[config,track,chain?.clip,chainDamage,duration,damage,detach,approach,ended,dead,avoided,disabled]);
  return ref;
}

