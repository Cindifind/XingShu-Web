import {useId,useLayoutEffect,useRef,type CSSProperties} from 'react';
import client from '../shared/moveArrow.json';

type Point={x:number;y:number};
export function MoveArrow({from,to,start,end,recommended,star,reduced,choose,highlight,label}:{
  from:number;to:number;start:Point;end:Point;recommended:boolean;star:number;reduced:boolean;
  choose:()=>void;highlight:(active:boolean)=>void;label:string;
}){
  const shape=useRef<SVGSVGElement>(null);
  const id='arrow'+useId().replace(/[^a-z0-9]/gi,'');
  useLayoutEffect(()=>{
    if(!shape.current||reduced)return;
    const {duration,keys}=recommended?client.suggest:client.normal;
    const animation=shape.current.animate(keys.map(([offset,value],i)=>({
      offset:i?offset:0,transform:'scale('+value+')',easing:'ease-in-out',
    })),{duration,iterations:Infinity});
    return ()=>animation.cancel();
  },[recommended,reduced]);
  const dx=end.x-start.x,dy=end.y-start.y;
  const distance=Math.hypot(dx,dy/.75)||1;
  // Flat board projection. The perspective camera replaces these values in project().
  const style={
    '--arrow-x':(start.x+dx/distance*20/21.2)*100+'%',
    '--arrow-y':(start.y+dy/distance*20/21.2-10*Math.SQRT1_2/21.2)*100+'%',
    '--angle':Math.atan2(dx,-dy)+'rad',
  } as CSSProperties;
  return <button className="move-arrow" type="button" data-from={from} data-to={to}
      data-recommended={recommended} style={style} aria-label={label+(recommended?'，推荐升星':'')}
      onPointerEnter={()=>highlight(true)} onPointerLeave={()=>highlight(false)}
      onFocus={()=>highlight(true)} onBlur={()=>highlight(false)} onClick={choose}>
    <span className="arrow-scale">
      <svg ref={shape} viewBox="-10 -10 120 120" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="white"/><stop offset=".35" stopColor="var(--lit)"/>
            <stop offset="1" stopColor="var(--shade)"/>
          </linearGradient>
        </defs>
        <g strokeLinejoin="round">
          <path d={client.Line001} transform="translate(0,5)" stroke="#241a32" strokeWidth="13" fill="var(--shade)"/>
          <path d={client.Line001} stroke="white" strokeWidth="7" fill={'url(#'+id+')'}/>
          <path d={client.Line001} fill="none" stroke="var(--shade)" strokeWidth="2"/>
        </g>
      </svg>
    </span>
    {recommended && <span className="arrow-stars" aria-hidden="true">
      {[0,1,2].map(i=><svg key={i} data-rank={i===star?'next':i<star?'won':'empty'} viewBox="-8 -8 116 116">
        <path d={client.Line002} strokeLinejoin="round" strokeWidth="9"/>
      </svg>)}
    </span>}
  </button>
}
