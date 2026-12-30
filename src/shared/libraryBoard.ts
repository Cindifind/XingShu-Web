import * as T from 'three'
import {actorLayout} from './motionLayout'
import {libraryHeight} from './actorLayout.json'
import {environment,geometry,get,particles,textureStore,type MapData} from './libraryScene'

export interface LibraryView {
  focus:number
  fps:number
  reduced:boolean
  duration:number
  from?:number
  pan:{current:{x:number;y:number}}
}

export function mountLibrary(canvas:HTMLCanvasElement, plane:HTMLDivElement,
  view:{current:LibraryView}, failed:()=>void) {
  const stage=plane.parentElement!
  const context=canvas.getContext('webgl2',{antialias:true,alpha:false})
  if(!context) throw Error('WebGL2 unavailable')
  const renderer=new T.WebGLRenderer({canvas,context})
  const textures=textureStore()
  const scene=new T.Scene()
  scene.background=new T.Color(0x221327)
  const camera=new T.PerspectiveCamera(45,1,.5,2200)
  const direction=new T.Vector3(.5,Math.SQRT1_2,.5)
  const target=new T.Vector3()
  const source=new T.Vector3()
  const point=new T.Vector3()
  const lands=new Map<number,T.Vector3>()
  const positions=new Map<number,{x:number;y:number}>()
  let zoom=1, pinch=0
  function setZoom(value:number){
    zoom=T.MathUtils.clamp(value,.65,1.45)
    stage.style.setProperty('--library-zoom',String(zoom))
    dirty=true
  }
  function wheel(event:WheelEvent){
    if(!stage.dataset.library||event.ctrlKey)return
    event.preventDefault()
    setZoom(zoom*Math.exp(-Math.sign(event.deltaY)*.1))
  }
  function touch(event:TouchEvent){
    if(!stage.dataset.library||event.touches.length!==2){ pinch=0; return }
    const [a,b]=event.touches
    const distance=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
    if(pinch>0) setZoom(zoom*distance/pinch)
    pinch=distance
  }
  let frame=0,closed=false,dirty=true,last=0,time=0,next=0
  let width=0,height=0,unit=0,anchorX=0,anchorY=0
  let lastFocus=-1,since=0,panX=0,panY=0
  let fx:ReturnType<typeof particles>
  function resize(){
    width=stage.clientWidth
    height=stage.clientHeight
    if(!width||!height) return
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.6))
    renderer.setSize(width,height,false)
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    dirty=true
  }
  const observer=new ResizeObserver(resize)
  let pieces:HTMLElement[]=[]
  function project(){
    const pan=view.current.pan.current
    // A diagonal move between two tiles covers one board unit horizontally.
    const distance=height*21.2/(2*unit*Math.tan(Math.PI/8))
    const dx=pan.x*15,dy=pan.y*21.2
    point.copy(target)
    point.x-=dx+dy
    point.z+=dx-dy
    camera.position.copy(point).addScaledVector(direction,distance)
    camera.lookAt(point)
    camera.setViewOffset(width,height,width*.5-anchorX,height*.5-anchorY,width,height)
    camera.updateMatrixWorld()
    for(const [id,land] of lands){
      const depth=-point.copy(land).applyMatrix4(camera.matrixWorldInverse).z
      point.copy(land).project(camera)
      const x=(point.x+1)*width*.5-anchorX
      const y=(1-point.y)*height*.5-anchorY
      positions.set(id,{x,y})
      // Near the camera plane, off-screen tiles can otherwise grow to thousands of pixels.
      const size=unit*distance/Math.max(depth,distance*.4)
      plane.style.setProperty('--lx'+id,x+'px')
      plane.style.setProperty('--ly'+id,y+'px')
      plane.style.setProperty('--ls'+id,depth>0?size+'px':'0px')
    }
    // Character.Init and BattleLogic.DeployPlayers use Unity +Z, negated in this scene.
    for(const piece of pieces){
      const d=piece.dataset
      const actor=actorLayout(Number(d.heroId),Number(d.skinId))
      const land=lands.get(Number(d.land)),center=positions.get(Number(d.land))
      if(!land || !center || !actor){delete d.layout;continue}
      const [x,y,z]=actor.offset
      const i=Number(d.index),count=Number(d.count)
      const shift=(i-(count+1)*.5)*7
      point.set(land.x+shift+x*.01,libraryHeight+y*.01,land.z-shift-(count>1?i*.2:0)-z*.01)
      const depth=-point.clone().applyMatrix4(camera.matrixWorldInverse).z
      point.project(camera)
      d.layout='projected'
      piece.style.setProperty('--actor-dx',((point.x+1)*width*.5-anchorX-center.x)+'px')
      piece.style.setProperty('--actor-dy',((1-point.y)*height*.5-anchorY-center.y)+'px')
      piece.style.setProperty('--actor-unit',depth>0 ? height*camera.projectionMatrix.elements[5]/(2*depth)+'px':'0px')
    }
    const center=positions.get(view.current.focus)!
    const id=view.current.from
    const pos=id===undefined?undefined:positions.get(id)
    if(pos){
      plane.style.setProperty('--jx'+id,String((pos.x-center.x)/unit))
      plane.style.setProperty('--jy'+id,String((pos.y-center.y)/unit))
    }
    // MoveArrow.UpdateArrow: offset in the horizontal plane, then lift above the tile.
    plane.querySelectorAll<HTMLElement>('.move-arrow').forEach(el=>{
      const a=lands.get(Number(el.dataset.from)),b=lands.get(Number(el.dataset.to))
      if(!a||!b)return
      point.subVectors(b,a)
      point.y=0
      point.normalize().multiplyScalar(20).add(a)
      point.y+=10
      const depth=-point.clone().applyMatrix4(camera.matrixWorldInverse).z
      point.project(camera)
      const x=(point.x+1)*width*.5-anchorX,y=(1-point.y)*height*.5-anchorY
      el.style.setProperty('--arrow-x',x+'px')
      el.style.setProperty('--arrow-y',y+'px')
      el.style.setProperty('--arrow-size',unit*distance/Math.max(depth,distance*.4)+'px')
      point.set(b.x,a.y+10,b.z).project(camera)
      const targetX=(point.x+1)*width*.5,targetY=(1-point.y)*height*.5
      point.set(a.x,a.y+10,a.z).project(camera)
      el.style.setProperty('--angle',Math.atan2(targetX-(point.x+1)*width*.5,(1-point.y)*height*.5-targetY)+'rad')
    })
    plane.querySelectorAll<SVGLineElement>('.arena-route line').forEach(line=>{
      const a=positions.get(Number(line.dataset.from)),b=positions.get(Number(line.dataset.to))
      if(!a||!b)return
      line.setAttribute('x1',String(a.x/unit));line.setAttribute('y1',String(a.y/unit))
      line.setAttribute('x2',String(b.x/unit));line.setAttribute('y2',String(b.y/unit))
    })
  }
  function draw(now:number){
    if(closed)return
    const v=view.current
    frame=requestAnimationFrame(draw)
    if(now+.5<next||!width||!height)return
    const interval=1000/v.fps
    next=(now-next>=interval?now:next)+interval
    const dt=Math.min(.08,(now-last)/1000)
    last=now
    if(getComputedStyle(stage).visibility==='hidden')return
    try{
      const pan=v.pan.current
      const focus=lands.get(v.focus)
      if(!focus)throw Error('Map_023 tile missing: '+v.focus)
      if(dirty){
        pieces=Array.from(plane.querySelectorAll<HTMLElement>('.arena-piece[data-land]'))
        unit=plane.getBoundingClientRect().width
        anchorX=plane.offsetLeft
        anchorY=plane.offsetTop
        if(!unit)return
        plane.style.setProperty('--library-unit',String(unit))
      }
      if(lastFocus!==v.focus){
        source.copy(lastFocus<0?focus:target)
        since=now
        lastFocus=v.focus
        dirty=true
      }
      if(dirty||!target.equals(focus)||panX!==pan.x||panY!==pan.y){
        const fraction=v.reduced?1:Math.min(1,(now-since)/v.duration)
        target.lerpVectors(source,focus,fraction)
        if(fraction===1)target.copy(focus)
        panX=pan.x;panY=pan.y
        project()
      }else if(v.reduced&&!fx.group.visible)return
      dirty=false
      fx.group.visible=!v.reduced
      time+=dt
      fx.update(time)
      renderer.render(scene,camera)
      if(!stage.dataset.library) stage.dataset.library='ready'
    }catch(err){fail(err)}
  }
  function dispose(){
    if(closed)return
    closed=true
    cancelAnimationFrame(frame)
    observer.disconnect()
    canvas.removeEventListener('webglcontextlost',fail)
    stage.removeEventListener('wheel',wheel)
    stage.removeEventListener('touchmove',touch)
    stage.removeEventListener('touchend',touch)
    stage.removeEventListener('touchcancel',touch)
    stage.style.removeProperty('--library-zoom')
    delete stage.dataset.library
    scene.traverse(node=>{
      if(node instanceof T.Mesh){
        node.geometry.dispose()
        node.material.dispose()
        if(node instanceof T.InstancedMesh) node.dispose()
      }
    })
    textures.dispose()
    renderer.dispose()
    if(!canvas.isConnected && !renderer.getContext().isContextLost()) renderer.forceContextLoss()
  }
  function fail(error:unknown){
    if(closed)return
    console.warn('异变图书馆切回平面棋盘',error)
    dispose()
    failed()
  }
  canvas.addEventListener('webglcontextlost',fail)
  async function start(){
    const [d,buf]:[MapData,ArrayBuffer]=await Promise.all([get('scene.json').then(r=>r.json()),geometry()])
    if(closed)return
    for(const [id,x,y,z] of d.lands)lands.set(id,new T.Vector3(x,y,-z))
    fx=particles(d.petals)
    scene.add(fx.group)
    await environment(scene,d.batches,buf,textures.load,true)
    if(closed){textures.dispose();return}
    stage.addEventListener('wheel',wheel,{passive:false})
    stage.addEventListener('touchmove',touch,{passive:true})
    stage.addEventListener('touchend',touch)
    stage.addEventListener('touchcancel',touch)
    observer.observe(stage)
    resize()
    frame=requestAnimationFrame(draw)
  }
  start().catch(fail)
  return {dispose,refresh(){dirty=true}}
}
