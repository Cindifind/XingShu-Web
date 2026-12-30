import * as T from 'three';
import {ImprovedNoise} from 'three/examples/jsm/math/ImprovedNoise.js';
import {assetUrl} from './config';
import {camera} from './actorLayout.json';
import {sample} from './motionLayout';

type Curve=[number]|[number,number]|[number,number[][],number[][]];
type Emitter={
  surface?:boolean;frame?:Curve;first?:Curve;cycles?:number;mat:string;geo:string|null;order:number;matrix:number[];start:number;end:number|null;follow:boolean;
  delay:Curve;length:number;loop:boolean;warm:boolean;align:number;life:Curve;speed:Curve;rotation:Curve;
  sizes:Curve[];colors:number[][];max:number;gradient:[number[][],number[][]]|null;scale:Curve;rate:Curve;
  bursts:[number,Curve,number,number,number][];shape:number;radius:number;extent:number[];
  initialGradient:Emitter['gradient'];noise:number[]|null;limit:number[]|null;worldForce:boolean;worldVelocity:boolean;
  velocity:Curve[];force:Curve[];custom:Curve[];tiles:number[];
};
type Material={name:string;tint:number[];src:number;dst:number;params:Record<string,number>;
  tex:Record<string,{file:string;st:number[]}>};
type Pack={items:Emitter[];mats:Record<string,Material>;geos:Record<string,{vertices:number[];indices:number[];uv:number[]}>};
const base=assetUrl('art/fight/fx/');
const noise=new ImprovedNoise();
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
function value(c:Curve|undefined,r:number,t=0){
  if(!c)return 0;
  if(c.length===1)return c[0];
  if(c.length===2)return mix(c[0],c[1],r);
  const top=sample(c[1],t);
  return c[0]*(c[2].length?mix(sample(c[2],t),top,r):top);
}
function channel(keys:number[][],index:number,t:number){
  if(!keys.length)return 1;
  if(t<=keys[0][0])return keys[0][index];
  for(let i=1;i<keys.length;i++){
    const a=keys[i-1],b=keys[i];
    if(t<=b[0])return mix(a[index],b[index],(t-a[0])/(b[0]-a[0]));
  }
  return keys[keys.length-1][index];
}

// Instances share geometry and material. The two rows project Unity's object space onto the battle plane.
const vertexShader=`
attribute vec4 rowX,rowY,tint,fx;
varying vec4 vTint;
varying vec2 vUV;
varying float dissolve;
uniform vec2 tiles;
void main(){
  vec4 p=vec4(position,1.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(dot(p,rowX),dot(p,rowY),0.,1.);
  vTint=tint;
  vUV=(uv+vec2(mod(fx.x,tiles.x),tiles.y-1.-floor(fx.x/tiles.x)))/tiles;
  dissolve=fx.y;
}`;

function shader(m:Material,e:Emitter,maps:Map<string,T.Texture>){
  const p=m.params;
  const uniforms:Record<string,T.IUniform>={time:{value:0},tiles:{value:new T.Vector2(...e.tiles)}};
  let declarations='',body='vec2 coord=vUV;vec4 c=vTint;';
  const num=(x:number)=>Number(x||0).toFixed(7);
  function tex(key:string,tag:string,dx=0,dy=0){
    const t=m.tex[key];
    if(!t)return;
    const id='map'+tag;
    declarations+='uniform sampler2D '+id+';\n';
    uniforms[id]={value:maps.get(t.file)};
    const [sx,sy,x,y]=t.st.map(num);
    body+=`vec4 ${tag}=texture2D(${id},coord*vec2(${sx},${sy})+vec2(${x},${y})+time*vec2(${num(dx)},${num(dy)}));`;
    return true;
  }
  if(tex('_UVDistortTex','warp',p._UVDistortSpeedX,p._UVDistortSpeedY))
    body+=`coord+=(warp.rg-.5)*${num(p._UVDistortStrength??p._UVDistortPower)};`;
  if(p._Disturb && tex('_DisturbTex','disturb',p._DisturbSpd,0))
    body+=`coord.x+=(disturb.r-.5)*${num(p._DisturbStr)}/float(textureSize(mapdisturb,0).x);`;
  if(tex('_MaskTex','coverage'))body+='c.a*=coverage.r;';
  const main=['_MainTex','_Main_Tex','_BaseMap'].find(k=>m.tex[k]);
  if(main){
    tex(main,'albedo',p._MainUVSpeedX??p._MainMoveSpd,p._MainUVSpeedY);
    if(m.name==='Screen_UI_Black'||m.name==='Trail_Line 1')body+='c.a*=albedo.r;';
    else if(m.name==='Glow-Mask 2')body+='c.a*=albedo.r;c.rgb*=albedo.rgb;';
    else if(m.name==='117_BG')body+='c.rgb=albedo.rgb;c.a*=albedo.a;';
    else body+='c*=albedo;';
  }
  if(m.name==='blur_bg_fadeY'){
    body+=`c.a*=smoothstep(${num(p._FadeOffset_Y)},${num(p._FadeOffset_Y+p._FadeWidth)},abs(vUV.y-.5)*2.);`;
  }
  if(tex('_BumpMap','normalTex')){
    body+='vec2 n=normalTex.ag*2.-1.;c.rgb*=1.+abs(n.x+n.y);c.a*=length(n);';
  }
  for(const i of ['1','2','3','d']){
    const k='_Mask_'+i;
    if(!tex('_MaskTex_'+i,'mask'+i,p[k+'_UVSpeedX'],p[k+'_UVSpeedY']))continue;
    const read='mask'+i+'.'+('rgba'[p[k+'_Channel']]||'r');
    body+=`c.a*=pow(clamp(${p[k+'_Invert']?'1.-':''}${read},0.,1.),${num(p[k+'_Power']??1)});`;
  }
  if(tex('_DissolveTex','noiseTex',p._DissolveUVSpeedX,p._DissolveUVSpeedY)){
    const read='noiseTex.'+('rgba'[p._DissolveChannel]||'r');
    body+=`float d=${p._DissolveInvert?'1.-':''}${read};
      float cut=${p._DissolveUseCustomData?'dissolve':num(p._DissolveThreshold)};
      c.a*=smoothstep(cut-${num(Math.max(.0001,p._DissolveSpread??0))},cut,d);`;
  }
  return new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader:`varying vec4 vTint;varying vec2 vUV;varying float dissolve;
      uniform float time;${declarations}
      void main(){${body}gl_FragColor=vec4(c.rgb,clamp(c.a,0.,1.));}`,
    side:T.DoubleSide,forceSinglePass:true,transparent:true,depthTest:false,depthWrite:false,
    // Composite into a transparent premultiplied canvas, including additive RGB without opaque alpha.
    blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:m.dst===1?T.OneFactor:T.OneMinusSrcAlphaFactor,
    blendSrcAlpha:m.dst===1?T.ZeroFactor:T.OneFactor,blendDstAlpha:m.dst===1?T.OneFactor:T.OneMinusSrcAlphaFactor,
  });
}

function emitter(e:Emitter,pack:Pack,maps:Map<string,T.Texture>,root:HTMLElement,origin:number){
  const g=new T.InstancedBufferGeometry();
  const source=pack.geos[e.geo||''];
  const mat=pack.mats[e.mat];
  const screen=['blur_bg_fadeY','Screen_UI_Black','Trail_Line 1','117_BG','M_流动材质_112A'].includes(mat.name);
  if(source && source.uv.length){
    g.setAttribute('position',new T.Float32BufferAttribute(source.vertices,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(source.uv,2));
    g.setIndex(source.indices);
  }else{
    const quad=new T.PlaneGeometry();
    g.setAttribute('position',quad.attributes.position);
    g.setAttribute('uv',quad.attributes.uv);
    g.setIndex(quad.index);
  }
  const m=shader(mat,e,maps);
  const mesh=new T.Mesh(g,m);
  mesh.frustumCulled=false;mesh.renderOrder=e.order;
  const matrix=e.matrix;
  if(e.surface){
    const row=(j:number)=>new T.InstancedBufferAttribute(new Float32Array(matrix.slice(j,j+4)),4);
    g.setAttribute('rowX',row(0));g.setAttribute('rowY',row(4));
    g.setAttribute('tint',new T.InstancedBufferAttribute(new Float32Array(mat.tint),4));
    g.setAttribute('fx',new T.InstancedBufferAttribute(new Float32Array(4),4));
    g.instanceCount=1;
    return {mesh,update:(time:number)=>{m.uniforms.time.value=time},dispose:()=>{g.dispose();m.dispose()}};
  }
  const delay=value(e.delay,Math.random());
  const lifeMax=Math.max(value(e.life,0),value(e.life,1));
  const rate=value(e.rate,Math.random());
  const count=Math.min(e.max,Math.ceil(lifeMax*rate)+e.bursts.reduce((acc,[,c,n])=>
    acc+Math.max(1,n)*Math.ceil(Math.max(value(c,0),value(c,1)))*(1+Math.ceil(lifeMax/e.length)),0)+1);
  function attr(name:string){
    const a=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
    g.setAttribute(name,a);return a;
  }
  const x=attr('rowX'),y=attr('rowY'),color=attr('tint'),fx=attr('fx');
  const len=(j:number)=>Math.hypot(matrix[j],matrix[j+4],matrix[j+8]);
  const seed=Math.random()*65535;
  function update(time:number){
    g.instanceCount=0;mesh.visible=false;
    const age=time-e.start-delay;
    if(age<0 || (e.end!=null && time>=e.end))return;
    const follow=e.follow?origin+Number(root.style.getPropertyValue('--move-a')):0;
    m.uniforms.time.value=age;
    // Stable seeds keep birth times and directions independent of the browser frame rate.
    function spawn(birth:number,id:number){
      const a=age-birth;
      if(a<0 || a>lifeMax || g.instanceCount>=count)return;
      let state=(seed+id*2654435761)>>>0;
      const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
      const life=value(e.life,rand());
      if(life<=a)return;
      const tn=a/life;
      const theta=rand()*Math.PI*2;
      const z=2*rand()-1;
      const radius=e.radius*Math.cbrt(rand());
      let dx=0,dy=0,dz=1,ox=0,oy=0,oz=0;
      if(e.shape===0){
        dx=Math.cos(theta)*Math.sqrt(1-z*z);dy=Math.sin(theta)*Math.sqrt(1-z*z);dz=z;
        ox=dx*radius;oy=dy*radius;oz=dz*radius;
      }else if(e.shape===8){
        ox=(rand()-.5)*e.extent[0];oy=(rand()-.5)*e.extent[1];oz=(rand()-.5)*e.extent[2];
      }
      const travel=value(e.speed,rand())*a;
      const move=(j:number,world=false)=>
        (world===e.worldVelocity?a*value(e.velocity[j],rand(),tn):0)+
        (world===e.worldForce ? .5*a*a*value(e.force[j],rand(),tn):0);
      ox+=dx*travel+move(0);oy+=dy*travel+move(1);oz+=dz*travel+move(2);
      const driftX=move(0,true),driftY=move(1,true);
      const index=g.instanceCount++;
      const scale=value(e.scale,rand(),tn);
      const w=value(e.sizes[0],rand())*scale,h=e.sizes[1]?value(e.sizes[1],rand())*scale:w;
      const depth=e.sizes[2]?value(e.sizes[2],rand())*scale:w;
      const turn=-value(e.rotation,rand());
      const cs=Math.cos(turn),sn=Math.sin(turn);
      for(const j of [0,4]){
        const u=e.align===0?(j===0?len(0):0):matrix[j];
        const v=e.align===0?(j===4?len(1):0):matrix[j+1];
        let delta=matrix[j]*ox+matrix[j+1]*oy+matrix[j+2]*oz;
        delta+=j===0?driftX:driftY;
        if(e.limit){
          const [limit,dampen]=e.limit;
          const excess=Math.max(0,Math.abs(delta)-limit*a);
          delta-=Math.sign(delta)*excess*(1-Math.pow(1-dampen,a*60));
        }
        if(e.noise){
          const [strength,frequency,scroll]=e.noise;
          delta+=strength*noise.noise(ox*frequency,oy*frequency+j,oz*frequency+scroll*age);
        }
        const pos=matrix[j+3]+delta+(j===0?follow:0);
        (j===0?x:y).setXYZW(index,(u*cs+v*sn)*w,(v*cs-u*sn)*h,e.align===0?0:matrix[j+2]*depth,pos);
      }
      if(screen){
        const half=camera.halfHeight/(Number(root.style.getPropertyValue('--cam-zoom'))||1);
        x.setXYZW(index,2*half*root.clientWidth/root.clientHeight,0,0,camera.x-Number(root.style.getPropertyValue('--cam-x')));
        y.setXYZW(index,0,2*half,0,camera.y+Number(root.style.getPropertyValue('--cam-y')));
      }
      const r=rand();
      const rgba=e.colors[0].map((v,i)=>(e.initialGradient?channel(e.initialGradient[i===3?1:0],i===3?1:i+1,r):
        mix(v,e.colors[1]?.[i]??v,r))*mat.tint[i]*
        (e.gradient?channel(e.gradient[i===3?1:0],i===3?1:i+1,tn):1));
      color.setXYZW(index,rgba[0],rgba[1],rgba[2],rgba[3]);
      const uv=e.frame?(value(e.first,rand())+value(e.frame,rand(),tn)*(e.cycles||1))%1:tn;
      fx.setXYZW(index,Math.floor(uv*e.tiles[0]*e.tiles[1]),value(e.custom[1],rand(),tn),0,0);
    }
    const start=e.warm && e.loop?age-lifeMax:Math.max(0,age-lifeMax);
    for(let n=Math.ceil(start*rate);rate>0 && n<=age*rate && (e.loop||n<e.length*rate);n++)spawn(n/rate,n);
    for(let k=Math.floor(start/e.length);k<=Math.floor(age/e.length) && (e.loop||k===0);k++){
      e.bursts.forEach(([at,c,cycles,interval,probability],i)=>{
        for(let j=0;j<(cycles||1);j++){
          const id=(k*256+i*16+j)*1024;
          const chance=Math.abs(Math.sin(id+seed)*43758.54)%1;
          if(chance>probability)continue;
          const total=Math.round(value(c,chance));
          for(let n=0;n<total;n++)spawn(k*e.length+at+j*interval,id+n);
        }
      });
    }
    if(g.instanceCount){
      mesh.visible=true;
      x.needsUpdate=y.needsUpdate=color.needsUpdate=fx.needsUpdate=true;
    }
  }
  return {mesh,update,dispose:()=>{g.dispose();m.dispose()}};
}

const packs=new Map<string,Promise<Pack>>();
export function prepareEffects(name:string){
  if(!packs.has(name)){
    packs.set(name,fetch(base+name+'.json').then(r=>{
      if(!r.ok)throw new Error(name+' '+r.status);
      return r.json();
    }).catch(err=>{packs.delete(name);throw err}));
  }
  return packs.get(name)!;
}

export function mountEffects(canvas:HTMLCanvasElement,name:string,front:boolean,origin:number,start:number){
  const root=canvas.closest<HTMLElement>('.fight-stage')!;
  const maps=new Map<string,T.Texture>();
  const systems:ReturnType<typeof emitter>[]=[];
  let renderer:T.WebGLRenderer|undefined;
  let disposed=false,frame=0;
  async function init(){
    const pack=await prepareEffects(name);
    if(disposed)return;
    const items=pack.items.filter(i=>(i.surface?i.order>=-2:i.order>0)===front);
    const loader=new T.TextureLoader();
    const files=new Set(items.flatMap(i=>Object.values(pack.mats[i.mat].tex).map(t=>t.file)));
    await Promise.all([...files].map(async file=>{
      const tex=await loader.loadAsync(base+file);
      if(disposed){tex.dispose();return}
      tex.wrapS=tex.wrapT=T.RepeatWrapping;
      maps.set(file,tex);
    }));
    if(disposed)return;
    renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
    const scene=new T.Scene();
    const cam=new T.OrthographicCamera(-1,1,1,-1,.01,100);
    for(const item of items){
      const system=emitter(item,pack,maps,root,origin);
      systems.push(system);scene.add(system.mesh);
    }
    const end=Math.max(...items.map(i=>i.end??Infinity));
    let w=0,h=0;
    function render(now:number){
      if(!renderer || disposed)return;
      const seconds=Math.max(0,now-start)/1000;
      if(seconds>=end){renderer.clear();return}
      if(canvas.clientWidth && canvas.clientHeight){
        if(canvas.clientWidth!==w || canvas.clientHeight!==h){
          renderer.setPixelRatio(Math.min(2,devicePixelRatio));
          renderer.setSize(w=canvas.clientWidth,h=canvas.clientHeight,false);
        }
        const read=(key:string)=>Number(root.style.getPropertyValue(key));
        const half=camera.halfHeight/(read('--cam-zoom')||1);
        cam.top=half;cam.bottom=-half;cam.right=half*w/h;cam.left=-cam.right;
        cam.position.set(camera.x-read('--cam-x'),camera.y+read('--cam-y'),10);
        cam.updateProjectionMatrix();
        for(const sys of systems)sys.update(seconds);
        renderer.render(scene,cam);
        canvas.dataset.ready='true';
      }
      frame=requestAnimationFrame(render);
    }
    render(performance.now());
  }
  init().catch(e=>{if(!disposed)console.warn('战斗粒子加载失败',name,e)});
  return ()=>{
    disposed=true;
    cancelAnimationFrame(frame);
    for(const sys of systems)sys.dispose();
    maps.forEach(tex=>tex.dispose());
    renderer?.dispose();
    renderer?.forceContextLoss();
    delete canvas.dataset.ready;
  };
}
