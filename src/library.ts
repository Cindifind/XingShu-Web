import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

import {environment,geometry,get,particles,textureStore,type MapData} from './shared/libraryScene'
const {load}=textureStore()
const el = (id:string)=>document.getElementById(id)!
const canvas = document.querySelector('canvas')!
const status = el('load')
async function run(){
  const context=canvas.getContext('webgl2',{antialias:true})
  if(!context) throw Error('请启用浏览器硬件加速和 WebGL 2')
  const renderer=new T.WebGLRenderer({canvas,context})
  const scene=new T.Scene()
  scene.background=new T.Color(0x221327)
  const camera=new T.PerspectiveCamera(45,1,.5,2200)
  const controls=new OrbitControls(camera,canvas)
  controls.screenSpacePanning=false
  controls.enableRotate=false
  controls.minDistance=55
  controls.maxDistance=1100
  controls.mouseButtons.LEFT=T.MOUSE.PAN
  controls.touches.ONE=T.TOUCH.PAN
  const [d,buf,graph]:[MapData,ArrayBuffer,{scenes:{Map_023:{edges:number[][]}}}]=await Promise.all([
    get('scene.json').then(r=>r.json()),geometry(),
    fetch(import.meta.env.BASE_URL+'boards/replay_boards.json').then(r=>r.json())
  ])
  const [fx,sheets]=await Promise.all([particles(d.petals),Promise.all(Object.keys(d.clips).map(async key=>{
    const tex=await load(key+'.webp')
    tex.colorSpace=T.SRGBColorSpace
    return [key,tex] as const
  })),environment(scene,d.batches,buf,load)])
  const atlas=new Map(sheets)
  scene.add(fx.group)
  const lands=d.lands.map(([,x,y,z])=>new T.Vector3(x,y+1.6,-z))
  const actor=new T.Sprite(new T.SpriteMaterial({transparent:true,depthWrite:false}))
  scene.add(actor)
  let index=d.lands.findIndex(([id])=>id===29),action='Idle',start=0,now=0,follow=true
  actor.position.copy(lands[index])
  function focus(p:T.Vector3,distance=145){
    controls.target.copy(p)
    camera.position.copy(p).addScaledVector(new T.Vector3(.5,Math.SQRT1_2,.5),distance)
    controls.update()
  }
  focus(actor.position)
  controls.addEventListener('start',()=>follow=false)
  const hint=document.querySelector('footer p')!
  const controlsHint=hint.textContent
  const buttons=document.querySelectorAll<HTMLButtonElement>('[data-motion]')
  function play(key:string){
    action=key
    start=now
    canvas.dataset.action=key
    canvas.dataset.land=String(d.lands[index][0])
    hint.textContent=queue.length?'前往 #'+d.lands[queue[queue.length-1]][0]+' · 剩余 '+queue.length+' 步':controlsHint
    el('step').textContent=queue.length?'停下':'走一步'
    buttons.forEach(b=>{
      b.disabled=queue.length>0
      b.classList.toggle('active',b.dataset.motion===key)
    })
  }
  const queue:number[]=[]
  const byId=new Map(d.lands.map(([id],i)=>[id,i]))
  const links=lands.map(()=>[] as number[])
  for(const [a,b] of graph.scenes.Map_023.edges){
    const i=byId.get(a),j=byId.get(b)
    if(i!==undefined&&j!==undefined){links[i].push(j);links[j].push(i)}
  }
  function step(to:number){
    if(queue.length||index===to) return
    const visited=new Map([[index,index]])
    for(const from of visited.keys()){
      for(const n of links[from]) if(!visited.has(n)) visited.set(n,from)
      if(visited.has(to)) break
    }
    if(!visited.has(to)) return
    for(let n=to;n!==index;n=visited.get(n)!) queue.unshift(n)
    play('Walk')
    follow=true
    if(controls.target.distanceTo(actor.position)>5) focus(actor.position,controls.getDistance())
  }
  buttons.forEach(b=>b.onclick=()=>{if(!queue.length)play(b.dataset.motion!)})
  el('step').onclick=()=>{
    if(queue.length){
      queue.splice(1)
      hint.textContent='到达下一格后停下'
    }else step(links[index].find(n=>n>index)??links[index][0])
  }
  el('center').onclick=()=>{follow=true;focus(actor.position)}
  el('overview').onclick=()=>{follow=false;focus(new T.Vector3(0,0,-15),Math.min(1100,505/Math.min(1,camera.aspect*1.1)))}
  el('fx').onclick=()=>{
    fx.group.visible=!fx.group.visible
    el('fx').setAttribute('aria-pressed',String(fx.group.visible))
  }
  let down:T.Vector2|undefined
  canvas.addEventListener('pointerdown',e=>down=e.isPrimary?new T.Vector2(e.clientX,e.clientY):undefined)
  canvas.addEventListener('pointerup',e=>{
    if(!down||down.distanceTo(new T.Vector2(e.clientX,e.clientY))>5) return
    const ray=new T.Raycaster()
    ray.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),camera)
    const point=ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-4.1),new T.Vector3())
    if(!point) return
    const target=lands.findIndex(l=>l.distanceTo(point)<13)
    if(target>=0) step(target)
  })
  function resize(){
    renderer.setPixelRatio(Math.min(1.6,devicePixelRatio))
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false)
    camera.aspect=canvas.width/canvas.height
    camera.updateProjectionMatrix()
  }
  window.addEventListener('resize',resize)
  resize()
  status.remove()
  const fps=document.querySelector('output')!
  let tick=performance.now(),n=0,last=tick
  play('Idle')
  renderer.setAnimationLoop(ms=>{
    if(ms-last<1000/120-.25) return
    const delta=Math.min(.08,(ms-last)/1000)
    last=ms
    now+=delta
    let elapsed=now-start
    if(queue.length){
      const a=lands[index],b=lands[queue[0]]
      const u=Math.min(1,elapsed*38/a.distanceTo(b))
      actor.position.lerpVectors(a,b,u)
      actor.position.y+=Math.abs(Math.sin(elapsed*10))*1.2
      if(follow){
        camera.position.add(actor.position).sub(controls.target)
        controls.target.copy(actor.position)
      }
      if(u===1){
        index=queue.shift()!
        play(queue.length?'Walk':'Idle')
        elapsed=0
      }
    }else if(action!=='Idle'&&elapsed>=d.clips[action].duration){
      play('Idle');elapsed=0
    }
    const clip=d.clips[action],tex=atlas.get(action)!
    const t=elapsed%clip.duration
    let f=clip.frames[0]
    for(const frame of clip.frames) if(frame[0]<=t) f=frame
    const [,x,y,w,h,px,py]=f
    const img=tex.image as HTMLImageElement
    tex.repeat.set(w/img.width,h/img.height)
    tex.offset.set(x/img.width,1-(y+h)/img.height)
    actor.material.map=tex
    actor.center.set(px/w,1-py/h)
    const scale=action==='Fight-attack'? .23:.12
    actor.scale.set(w*scale,h*scale,1)
    fx.update(now)
    renderer.render(scene,camera)
    n++
    if(ms-tick>=1000){fps.value=Math.round(n*1000/(ms-tick))+' FPS';n=0;tick=ms}
  })
}
run().catch(e=>{console.error(e);status.textContent='加载失败 · '+e.message})

