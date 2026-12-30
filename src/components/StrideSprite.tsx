import {useLayoutEffect,useRef,type CSSProperties} from 'react';
import {assetUrl} from '../shared/config';
import {actorLayout} from '../shared/motionLayout';
import type {Sheet} from '../shared/stride';

export function StrideSprite({sheet,hero,item,mirror,speed,started,battle=false,once=false,onError}:{
  sheet:Sheet;hero?:number;item?:number;mirror:boolean;speed:number;started:number;battle?:boolean;once?:boolean;onError?:()=>void;
}){
  const ref=useRef<HTMLSpanElement>(null);
  const error=useRef(onError);
  error.current=onError;
  const actor=actorLayout(hero,item);
  const [w,h,x,y,ms]=sheet.meta;
  const scale=actor?(battle?actor.scale[1]:actor.scale[0]*4):1;
  useLayoutEffect(()=>{
    const el=ref.current;
    if(!el)return;
    const image=new Image();
    image.onerror=()=>error.current?.();
    image.src=assetUrl('art/stride/'+sheet.file);
    const {ends,cols,rows}=sheet;
    const length=ends[ends.length-1]||ms;
    const frames=ends.map((_,i)=>({
      backgroundPosition:(i%cols)*100/Math.max(1,cols-1)+'% '+Math.floor(i/cols)*100/Math.max(1,rows-1)+'%',
      offset:i?ends[i-1]/length:0,easing:'steps(1,end)',
    }));
    frames.push({...frames[frames.length-1],offset:1});
    const animation=el.animate(frames,{duration:length/speed,iterations:once?1:Infinity,fill:'both'});
    // A piece is reparented to the destination tile on every step.
    animation.currentTime=Math.max(0,performance.now()-started);
    return ()=>{animation.cancel();image.onerror=null};
  },[sheet,speed,started,ms,once]);
  const style={
    '--frame-foot':`calc(var(--world-unit) * ${-y*scale})`,
    '--frame-height':`calc(var(--world-unit) * ${h*scale})`,
    '--frame-anchor':-100*x/w+'%',
    '--frame-flip':mirror?-1:1,
    transformOrigin:`${100*x/w}% 50%`,aspectRatio:String(w/h),
    backgroundImage:`url("${assetUrl('art/stride/'+sheet.file)}")`,
    backgroundSize:`${sheet.cols*100}% ${sheet.rows*100}%`,backgroundRepeat:'no-repeat',
  } as CSSProperties;
  return <span ref={ref} className="stride-sprite frame-aligned" style={style} data-clip={sheet.file} aria-hidden="true"/>;
}
