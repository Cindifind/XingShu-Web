import * as T from 'three';
import {assetUrl} from './config';
import {camera} from './actorLayout.json';

type SkinMesh={file:string;order:number;frames:number[][];uv:number[];indices:number[];ms:number};
type Plate={order:number;states:Partial<Record<string,{file:string;w:number;h:number;x:number;y:number;rotation:number;flip:boolean}|null>>};

// Draw garden planes and skinned meshes in the same transparent queue as Unity's sortingOrder.
export function mountGarden(canvas:HTMLCanvasElement,layers:Plate[],ready:()=>void){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  const scene=new T.Scene();
  const cam=new T.OrthographicCamera(-1,1,1,-1,.01,100);
  const root=canvas.closest<HTMLElement>('.fight-stage')!;
  const textures=new Map<string,T.Texture>();
  const controller=new AbortController();
  const signal=controller.signal;
  let frame=0;
  const base=assetUrl('art/fight/');
  const pending:Promise<void>[]=[];
  const actors:{pos:T.BufferAttribute;data:SkinMesh}[]=[];
  function add(file:string,geometry:T.BufferGeometry,order:number){
    let map=textures.get(file);
    if(!map){
      map=new T.Texture();
      map.colorSpace=T.SRGBColorSpace;
      textures.set(file,map);
      const texture=map;
      pending.push(new Promise<void>((resolve,reject)=>{
        // Use one request for each shared atlas and retain the decoded texture.
        const img=new Image();
        img.onload=()=>{if(!signal.aborted){texture.image=img;texture.needsUpdate=true}resolve()};
        img.onerror=reject;
        img.src=base+file;
      }));
    }
    const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({map,side:T.DoubleSide,transparent:true,depthWrite:false}));
    mesh.renderOrder=order;
    mesh.frustumCulled=false;
    scene.add(mesh);
    return mesh;
  }
  async function start(){
    const response=await fetch(base+'special/120003.json',{signal});
    if(!response.ok)throw Error('Garden data '+response.status);
    const skins:SkinMesh[]=await response.json();
    if(signal.aborted)return;
    for(const layer of layers){
      const plate=layer.states.idle;
      if(!plate)continue;
      const m=add(plate.file,new T.PlaneGeometry(plate.w,plate.h),layer.order);
      m.position.set(plate.x,plate.y,0);
      m.rotation.z=-T.MathUtils.degToRad(plate.rotation);
      if(plate.flip)m.scale.y=-1;
    }
    for(const data of skins){
      const geometry=new T.BufferGeometry();
      const pos=new T.BufferAttribute(new Float32Array(data.uv.length/2*3),3);
      geometry.setAttribute('position',pos);
      geometry.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2));
      geometry.setIndex(data.indices);
      add(data.file,geometry,data.order);
      actors.push({data,pos});
    }
    await Promise.all(pending);
    if(signal.aborted)return;
    const start=performance.now();
    let w=0,h=0;
    function render(now:number){
      if(signal.aborted)return;
      const width=canvas.clientWidth,height=canvas.clientHeight;
      if(width && height){
        if(width!==w || height!==h){
          renderer.setPixelRatio(Math.min(2,devicePixelRatio));
          renderer.setSize(w=width,h=height,false);
        }
        const read=(k:string)=>Number(root.style.getPropertyValue(k));
        const half=camera.halfHeight/(read('--cam-zoom')||1);
        cam.top=half;cam.bottom=-half;cam.right=half*w/h;cam.left=-cam.right;
        cam.position.set(camera.x-read('--cam-x'),camera.y+read('--cam-y'),10);
        cam.updateProjectionMatrix();
        for(const {data,pos} of actors){
          const t=(Math.max(0,now-start)%data.ms)/data.ms*(data.frames.length-1);
          const i=Math.floor(t),a=data.frames[i],b=data.frames[i+1];
          for(let j=0;j<a.length;j+=2)pos.setXY(j/2,T.MathUtils.lerp(a[j],b[j],t-i),T.MathUtils.lerp(a[j+1],b[j+1],t-i));
          pos.needsUpdate=true;
        }
        renderer.render(scene,cam);
      }
      frame=requestAnimationFrame(render);
    }
    render(start);
    ready();
  }
  start().catch(e=>{if(!signal.aborted)console.warn('战斗场景保留静态背景',e)});
  return ()=>{
    controller.abort();
    cancelAnimationFrame(frame);
    scene.children.forEach(child=>{
      const mesh=child as T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
      mesh.geometry.dispose();mesh.material.dispose();
    });
    textures.forEach(tex=>tex.dispose());
    renderer.dispose();
  };
}

