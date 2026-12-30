import * as T from 'three'

type RGB = [number,number,number]
type Batch = {vertices:number;indices:number;material:{
  name:string;uv:number[];base:string|null;glow:string|null;color:RGB;emit:RGB
}}
type Petals = {pos:RGB;radius:number;life:number[];size:number[];rate:number;gravity:number;force:number;spin:number;color:RGB;vertices:number[];indices:number[]}
type Clip = {duration:number;frames:number[][]}
export type MapData = {lands:[number,number,number,number,string][];batches:Batch[];petals:Petals;clips:Record<string,Clip>}
const path = import.meta.env.BASE_URL+'art/library/'
export function textureStore(){
  const loader = new T.TextureLoader()
  const images = new Map<string,Promise<T.Texture>>()
  function load(file:string){
    if(!images.has(file)) images.set(file,loader.loadAsync(path+file))
    return images.get(file)!
  }
  function dispose(){
    for(const pending of images.values()) pending.then(texture=>texture.dispose(),()=>{})
    images.clear()
  }
  return {load,dispose}
}
export async function get(file:string){
  const res = await fetch(path+file)
  if(!res.ok) throw Error(file+' '+res.status)
  return res
}
export async function geometry(){
  const buf=await (await get('mesh.bin.gz')).arrayBuffer()
  if(new DataView(buf).getUint16(0)!==0x1f8b) return buf
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export async function environment(scene:T.Scene,batches:Batch[],buf:ArrayBuffer,load:(file:string)=>Promise<T.Texture>,board=false){
  const light = await load('light.webp')
  const root = new T.Group()
  root.scale.z=-1
  scene.add(root)
  let offset=0
  await Promise.all(batches.map(async({vertices,indices,material:m})=>{
    // Skip the baked discs but consume their section of the shared byte stream.
    if(board && m.name.startsWith('Platform_')){
      offset+=vertices*28+indices*4
      return
    }
    const geo = new T.BufferGeometry()
    const data = new T.InterleavedBuffer(new Float32Array(buf,offset,vertices*7),7)
    offset+=vertices*28
    geo.setAttribute('position',new T.InterleavedBufferAttribute(data,3,0))
    geo.setAttribute('uv',new T.InterleavedBufferAttribute(data,2,3))
    geo.setAttribute('lightUV',new T.InterleavedBufferAttribute(data,2,5))
    geo.setIndex(new T.BufferAttribute(new Uint32Array(buf,offset,indices),1))
    offset+=indices*4
    const [base,glow]=await Promise.all([m.base&&load(m.base),m.glow&&load(m.glow)])
    for(const tex of [base,glow]) if(tex) tex.wrapS=tex.wrapT=T.RepeatWrapping
    const beam=m.name.startsWith('M_Line')
    const leaves=m.name==='shuye_mat'
    const mat=new T.ShaderMaterial({
      transparent:beam||leaves,depthWrite:!beam&&!leaves,
      blending:beam?T.AdditiveBlending:T.NormalBlending,
      side:T.DoubleSide,
      uniforms:{albedo:{value:base||null},glow:{value:glow||null},baked:{value:light},
        tint:{value:new T.Vector3(...m.color)},emission:{value:new T.Vector3(...m.emit)}},
      vertexShader:`
        attribute vec2 lightUV;
        varying vec2 st, lm; varying vec3 world;
        void main(){
          world=position;
          st=uv*vec2(${m.uv[0]},${m.uv[1]})+vec2(${m.uv[2]},${m.uv[3]}); lm=lightUV;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform sampler2D albedo, baked, glow;
        uniform vec3 tint, emission;
        varying vec2 st,lm; varying vec3 world;
        void main(){
          vec4 tex=${base?'texture2D(albedo,st)':'vec4(1.)'};
          vec3 lit=lm.x<0.?vec3(1.):vec3(.37)+sqrt(texture2D(baked,lm).rgb)*1.10;
          vec3 color=tex.rgb*tint*lit;
          ${glow?'color+=texture2D(glow,st).rgb*emission*.36;':''}
          gl_FragColor=vec4(color,${beam?'tex.a*.08*(1.-smoothstep(4.,30.,abs(world.x)))*smoothstep(0.,50.,world.y+5.)':leaves?'tex.a':'1.'});
        }`
    })
    const mesh = new T.Mesh(geo,mat)
    mesh.name=m.name
    root.add(mesh)
  }))
}

// Instanced HuaBan_02 mesh. Approximate Unity's force, drag, noise and size curves.
export function particles(p:Petals){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p.vertices,3))
  geo.setIndex(p.indices)
  geo.computeVertexNormals()
  const count=Math.ceil(p.rate*p.life[1])
  const mat=new T.MeshBasicMaterial({color:new T.Color(...p.color),side:T.DoubleSide})
  const group=new T.InstancedMesh(geo,mat,count)
  group.frustumCulled=false
  const obj=new T.Object3D()
  const seeds=Array.from({length:count},(_,i)=>{
    const rnd=()=>T.MathUtils.seededRandom()
    T.MathUtils.seededRandom(32+i*101)
    const angle=rnd()*2*Math.PI,r=Math.sqrt(rnd())*p.radius
    const mix=([a,b]:number[])=>a+(b-a)*rnd()
    group.setColorAt(i,new T.Color(1+rnd()*.7,1+rnd()*2,1+rnd()*.4))
    return {x:r*Math.cos(angle),z:r*Math.sin(angle),life:mix(p.life),size:mix(p.size),angle}
  })
  return {group,update(t:number){
    if(!group.visible) return
    seeds.forEach(({x,z,life,size,angle},i)=>{
      const age=(t+i/p.rate)%p.life[1]
      const phase=age*1.7+angle
      obj.position.set(p.pos[0]+x+Math.sin(phase)*3,Math.max(4,p.pos[1]-p.gravity*age*age*.27),
        -p.pos[2]+z+age*p.force+Math.cos(phase)*2)
      obj.rotation.set(phase,angle+age*p.spin*.4,angle+Math.sin(phase))
      obj.scale.setScalar(size*Math.max(0,Math.min(1,age*3,(life-age)*2)))
      obj.updateMatrix()
      group.setMatrixAt(i,obj.matrix)
    })
    group.instanceMatrix.needsUpdate=true
  }}
}

