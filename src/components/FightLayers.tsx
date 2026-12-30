import {Fragment,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {MovieCue,Timeline} from '../shared/motionLayout';
import {assetUrl} from '../shared/config';
import effects from '../shared/battleFx.json';
import overlayData from '../shared/fightOverlays.json';
import quads from '../shared/fightQuads.json';
import {timelines} from '../shared/actorTimeline.json';
import layout from '../shared/specialStages.json';
import extras from '../shared/fightExtras.json';
import mask from '../shared/fightMask.json';
import forest from '../shared/forestStage.json';
import {camera} from '../shared/actorLayout.json';

type ElementState={file:string;x:number;y:number;w:number;h:number;rotation:number;flip:boolean;ms?:number;loop?:boolean;path?:number[][];speed?:number;additive?:boolean};
type Layer={name:string;order:number;target:string;initial:string;states:Partial<Record<string,ElementState|null>>};
const prefabs:Record<string,Layer[]>=layout;
const phaseTracks:Record<string,Timeline>=extras;
const art=(name:string)=>assetUrl('art/fight/'+name);

type Quad={name:string;x:number;y:number;w:number;h:number;speed:number;order:number;follow?:boolean;start?:number;duration?:number};
const planes:Record<string,Quad>=quads;
const trackNames=new Map<Timeline,string>(Object.entries(timelines).map(([key,value])=>[value,key]));

type Overlay=ElementState & {start:number;duration:number;order:number;follow:boolean};
const overlays:Record<string,Overlay[]>=overlayData;
const scheduledFiles=new Set(Object.values(overlays).flat().map(layer=>layer.file));
export function scheduledEffect(file:string){
  return scheduledFiles.has(file.split('/').pop()!);
}

function AttackLayer({cue,origin}:{cue:Overlay;origin:number}){
  const [active,setActive]=useState(false);
  useLayoutEffect(()=>{
    const start=window.setTimeout(()=>setActive(true),cue.start*1000);
    const stop=window.setTimeout(()=>setActive(false),(cue.start+cue.duration)*1000);
    return ()=>{clearTimeout(start);clearTimeout(stop)};
  },[cue]);
  if(!active)return null;
  return <img className="fight-object" alt="" data-overlay={cue.file} src={art(cue.file)}
    style={{left:`calc(50% + (${cue.x-camera.x+(cue.follow?origin:0)} + ${cue.follow?'var(--move-a,0)':'0'}) * var(--unit))`,
      top:`calc(50% - ${cue.y-camera.y} * var(--unit))`,width:`calc(${cue.w} * var(--unit))`,
      height:`calc(${cue.h} * var(--unit))`,transform:`rotate(${cue.rotation}deg) scaleY(${cue.flip?-1:1})`}}/>;
}

export function AttackLayers({track,origin,front}:Pick<Props,'track'> & {origin:number;front:boolean}){
  const key=track && trackNames.get(track);
  if(!key || !overlays[key])return null;
  return <div className={front?'fight-objects front':'fight-objects'} aria-hidden="true">
    {overlays[key].map((cue,i)=>(cue.order>0)===front &&
      <AttackLayer key={key+i} cue={cue} origin={origin}/>)}
  </div>;
}

const emitters:Record<string,number[]>=effects;
function FxCanvas({name,front,origin}:{name:string;front:boolean;origin:number}){
  const ref=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const canvas=ref.current!;
    const start=performance.now();
    let disposed=false,stop:(()=>void)|undefined;
    import('../shared/fightParticles').then(({mountEffects})=>{
      if(!disposed)stop=mountEffects(canvas,name,front,origin,start);
    }).catch(e=>console.warn('粒子模块加载失败',e));
    return ()=>{disposed=true;stop?.()};
  },[name,front,origin]);
  return <canvas className="fight-particles" data-front={front && !name.startsWith('FightBackGround')} data-fx={name} ref={ref} aria-hidden="true"/>;
}
export function AttackParticles({track,origin,front,ended}:Props & {origin:number;front:boolean}){
  const name=track && trackNames.get(track);
  useEffect(()=>{
    if(!front && !ended && name && emitters[name]){
      import('../shared/fightParticles').then(m=>m.prepareEffects(name)).catch(()=>{});
    }
  },[name,ended,front]);
  return ended && name && emitters[name]?.includes(Number(front))
    ? <FxCanvas key={name} name={name} front={front} origin={origin}/> : null;
}

function VideoPlane({q,origin}:{q:Quad;origin:number}){
  const ref=useRef<HTMLVideoElement>(null);
  useLayoutEffect(()=>{
    const el=ref.current!;
    el.playbackRate=q.speed;
    const stop=q.duration && window.setTimeout(()=>{el.pause();el.hidden=true},q.duration*1000);
    return ()=>{if(stop)clearTimeout(stop)};
  },[q]);
  const x=(q.follow?origin+q.x:q.x)-camera.x;
  return <video ref={ref} muted playsInline autoPlay loop={!q.duration} className="fight-object"
    src={art(q.name+'.webm')} style={{
      left:`calc(50% + (${x} + ${q.follow?'var(--move-a,0)':'0'}) * var(--unit))`,
      top:`calc(50% - ${q.y-camera.y} * var(--unit))`,
      width:`calc(${Math.abs(q.w)} * var(--unit))`,height:`calc(${q.h} * var(--unit))`,
      transform:`scaleX(${Math.sign(q.w)})`,objectFit:'fill'
    }}/>;
}

export function StagePlanes({stage,track,ended,origin,won}:Props & {stage:string;origin:number;won:boolean}){
  const base=planes[stage];
  const strike=track && trackNames.get(track);
  const overlay=strike && planes[won?strike.replace(/FightAttack.*$/,'FightWin'):strike];
  return <>
    {base && <VideoPlane key={base.name} q={base} origin={0}/>}
    {ended && overlay && <VideoPlane key={overlay.name} q={overlay} origin={origin}/>}
  </>;
}

function Movie({cue,ended}:{cue:MovieCue;ended:boolean}){
  const ref=useRef<HTMLVideoElement>(null);
  useLayoutEffect(()=>{
    const video=ref.current;
    if(!video || !ended || !cue)return;
    const start=performance.now()+cue.start*1000;
    let frame=0;
    const sync=()=>{
      const t=(performance.now()-start)/1000;
      if(t>=cue.duration || video.ended){
        video.pause();
        video.hidden=true;
        return;
      }
      if(t>=0){
        if(video.readyState>=1 && Math.abs(video.currentTime-t)>.1 && !video.seeking)
          video.currentTime=Math.min(t,video.duration);
        if(video.hidden){
          video.hidden=false;
          void video.play().catch(()=>{video.hidden=true;cancelAnimationFrame(frame)});
        }
      }
      frame=requestAnimationFrame(sync);
    };
    sync();
    return ()=>{
      cancelAnimationFrame(frame);
      video.pause();
      video.hidden=true;
    };
  },[cue,ended]);
  const file=cue.name+".webm";
  return <video ref={ref} hidden muted playsInline preload="auto" className="fight-timeline-video"
    data-layer={cue?.bg?'quad':'ui'} style={{transform:'scale('+cue.scale+')',zIndex:cue.bg?(cue.order<0?0:1):2}} src={art(file)}/>;
}

type Props={track?:Timeline;ended:boolean};
export function FightMovies({track,ended}:Props){
  const host=useRef<HTMLSpanElement>(null);
  useLayoutEffect(()=>{
    const stage=host.current?.parentElement;
    if(!stage || !ended || !track?.hud)return;
    const timers=track.hud.flatMap(cue=>[
      window.setTimeout(()=>stage.dataset.diceHidden='true',cue.start*1000),
      window.setTimeout(()=>delete stage.dataset.diceHidden,(cue.start+cue.duration)*1000),
    ]);
    return ()=>{timers.forEach(clearTimeout);delete stage.dataset.diceHidden};
  },[ended,track]);
  return <span ref={host} className="fight-movies">{track?.movies?.map((cue,i)=>
    <Movie key={cue.name+i} cue={cue} ended={ended}/>
  )}</span>;
}

export function ForestStage({track,ended,reduced}:Props & {reduced:boolean}){
  const host=useRef<HTMLDivElement>(null);
  const [ready,setReady]=useState(false);
  const [active,setActive]=useState(false);
  useEffect(()=>{
    const el=host.current;
    if(!el)return;
    let disposed=false;
    let player:import('@esotericsoftware/spine-player').SpinePlayer|undefined;
    const base=art('117006/FightBG_117_04');
    const stage=el.closest<HTMLElement>('.fight-stage')!;
    const {x,y,scale}=forest.spine;
    const height=2*camera.halfHeight/scale;
    const width=height*el.clientWidth/el.clientHeight;
    import('@esotericsoftware/spine-player').then(({SpinePlayer})=>{
      if(disposed)return;
      player=new SpinePlayer(el,{
        skeleton:base+'.skel',atlas:base+'.atlas',animation:'Idle',
        showLoading:false,showControls:false,interactive:false,alpha:true,preserveDrawingBuffer:false,
        backgroundColor:'#00000000',
        viewport:{x:(camera.x-x)/scale-width/2,y:(camera.y-y)/scale-height/2,
          width,height,padLeft:0,padRight:0,padTop:0,padBottom:0},
        // Project directly into the current camera. Moving a cropped canvas would expose its edges.
        update:p=>{
          const rig=p.sceneRenderer?.camera;
          if(!rig || !p.canvas?.height)return;
          const val=(key:string)=>Number(stage.style.getPropertyValue(key));
          rig.zoom=height/(p.canvas.height*(val('--cam-zoom')||1));
          rig.position.x=(camera.x-x-val('--cam-x'))/scale;
          rig.position.y=(camera.y-y+val('--cam-y'))/scale;
          rig.update();
        },
        success:p=>{if(!disposed){setReady(true);if(reduced)p.pause()}},
        error:(_,reason)=>console.warn('森姬场景载入失败',reason),
      });
    }).catch(error=>console.warn('森姬场景载入失败',error));
    return ()=>{disposed=true;player?.dispose()};
  },[reduced]);
  useEffect(()=>{
    // The paired 117006obj1 C clip is a fully transparent key, hiding A while B plays.
    const cue=track?.elements?.find(e=>e.key==='117006obj2' && e.state==='B');
    if(!ended||!cue||reduced)return;
    const start=window.setTimeout(()=>setActive(true),cue.start*1000);
    const stop=window.setTimeout(()=>setActive(false),(cue.start+cue.duration)*1000);
    return ()=>{clearTimeout(start);clearTimeout(stop);setActive(false)};
  },[ended,track,reduced]);
  return <>
    <div className="forest-spine" ref={host}/>
    {ready && !reduced && <FxCanvas name="FightBackGround_117006" front={false} origin={0}/>}
    <div className="forest-effects">
    {ready && !reduced && (['a','b'] as const).map(k=>{
      const layer=forest[k];
      return <img className="forest-element" key={k+(active?'1':'0')} hidden={(k==='b')!==active}
        style={{left:`calc(50% + ${layer.x-camera.x} * var(--base))`,
          top:`calc(50% + ${camera.y-layer.y} * var(--base))`,width:`calc(${layer.scale} * var(--base))`}}
        src={art('117006/'+k+'.webp')} alt=""/>;
    })}
    {!ready && <div className="fight-platform"><img src={art('FightBackGround-floor.webp')} alt=""/><img src={art('FightBackGround-floor.webp')} alt=""/></div>}
    </div>
  </>;
}

function ScreenMask({track,ended,moving,phase}:Props & {moving:boolean;phase?:Timeline}){
  const ref=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const state=ended?'Out':'In';
    const cue=(ended?track:moving?phase:undefined)?.elements?.find(e=>e.key==='10602bg' && e.state===state);
    if(!cue || !ref.current)return;
    const curve=mask[state];
    const animation=ref.current.animate(curve.values.map(opacity=>({opacity})),{
      delay:cue.start*1000,duration:curve.ms,fill:'both',
    });
    return ()=>animation.cancel();
  },[ended,moving,phase,track]);
  return <div ref={ref} style={{position:'absolute',inset:0,background:'black',opacity:0,
    maskImage:'url("'+art('special/106004-mask.png')+'")',maskMode:'luminance',maskSize:'100% 100%'}}/>;
}

function StageObject({layer,track,ended,moving,reduced,phase}:Props & {
  layer:Layer; moving:boolean;reduced:boolean;phase?:Timeline;
}){
  const [state,setState]=useState(layer.initial);
  const img=useRef<HTMLImageElement>(null);
  const current=layer.states[state];
  useLayoutEffect(()=>{
    const cues=reduced?undefined:(ended?track:moving?phase:undefined)?.elements;
    const timers:number[]=[];
    setState(layer.initial);
    for(const cue of cues??[]){
      if(cue.key!==layer.target)continue;
      if(!cue.start)setState(cue.state);
      else timers.push(window.setTimeout(()=>setState(cue.state),cue.start*1000));
    }
    return ()=>timers.forEach(clearTimeout);
  },[ended,moving,reduced,track,phase,layer]);
  useLayoutEffect(()=>{
    const el=img.current;
    if(!el || !current?.path || !current.ms || reduced)return;
    const animation=el.animate(current.path.map(([x,y])=>({
      translate:`calc(-50% + ${x} * var(--unit)) calc(-50% - ${y} * var(--unit))`
    })),{duration:current.ms,iterations:current.loop?Infinity:1,fill:'forwards'});
    return ()=>animation.cancel();
  },[current,reduced]);
  if(!current || (reduced && current.ms))return null;
  const flow=current.speed;
  if(flow)return <div className="fight-object fight-cloud" style={{
    ...{'--cloud-width':`calc(${current.w} * var(--unit))`},
    left:`calc(50% + ${current.x-camera.x} * var(--unit))`,top:`calc(50% - ${current.y-camera.y} * var(--unit))`,
    width:`calc(${current.w} * var(--unit))`,height:`calc(${current.h} * var(--unit))`,
    backgroundImage:`url("${art(current.file)}")`,mixBlendMode:current.additive?'screen':'normal',
    animation:reduced?'none':`fight-cloud-scroll ${1/Math.abs(flow)}s linear infinite ${flow<0?'reverse':'normal'}`,
  }}/>;
  return <img key={current.file} ref={img} alt="" className="fight-object" data-obj={layer.target||layer.name}
    src={art(current.file)} style={{
      left:`calc(50% + ${current.x-camera.x} * var(--unit))`,
      top:`calc(50% - ${current.y-camera.y} * var(--unit))`,
      width:`calc(${current.w} * var(--unit))`,height:`calc(${current.h} * var(--unit))`,
      transform:`rotate(${current.rotation}deg) scaleY(${current.flip?-1:1})`,
    }}/>;
}

function Garden({layers}:{layers:Layer[]}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    const el=canvas.current;
    if(!el)return;
    let disposed=false,stop:(()=>void)|undefined;
    import('../shared/fightGarden').then(({mountGarden})=>{
      if(!disposed)stop=mountGarden(el,layers,()=>setReady(true));
    }).catch(e=>console.warn('保留静态战斗场景',e));
    return ()=>{disposed=true;stop?.()};
  },[layers]);
  return <canvas className="fight-garden" ref={canvas} data-ready={ready} hidden={!ready}/>;
}

export function StageObjects({stage,track,ended,moving,reduced,front,won}:Props & {
  stage:string; moving:boolean; reduced:boolean;front:boolean;won:boolean;
}){
  const layers=prefabs[stage]?.filter(layer=>(layer.order>0)===front);
  if(!layers?.length){
    return !reduced && front && stage==='FightBackGround_306'?<FxCanvas name={stage} front origin={0}/>:null;
  }
  const phase=Object.entries(phaseTracks).find(([name,t])=>name.endsWith('MoveStart') &&
    t.elements?.some(c=>layers.some(l=>l.target===c.key)))?.[1];
  return <>
    {stage==='FightBackGround_120003' && !front && !reduced && <Garden layers={prefabs[stage]}/>}
    <div className={front?'fight-objects front':'fight-objects'} aria-hidden="true">
    {!front && !reduced && stage==='FightBackGround_106004' &&
      <ScreenMask track={track} ended={ended} moving={moving} phase={phase}/>}
    {layers.map(layer=>{
      const cloudStage=stage==='FightBackGround_121_03' && !reduced;
      const fallback=cloudStage && ['cloud_back','fog_back','Fight_121_03_CloudBlue'].includes(layer.name);
      return <Fragment key={stage+layer.name}>
        {cloudStage && layer.name==='BGB_GUGU' && <FxCanvas name={stage} front origin={0}/>}
        <span className={fallback?'cloud-fallback':undefined} style={{display:'contents'}}>
          <StageObject layer={layer} phase={phase} ended={ended} moving={moving} reduced={reduced}
            track={won && stage==='FightBackGround_130002'?phaseTracks.Hero130_Max_FightWin:track}/>
        </span>
        {cloudStage && layer.order===-22 && <FxCanvas name={stage} front={false} origin={0}/>}
      </Fragment>;
    })}
  </div></>;
}
