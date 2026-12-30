import{k as V,B as A,F as I,l as U,D as B,d as x,I as $,O as z,G as _,m as k,n as b,o as P,p as j,q as C,V as M,A as F,N as R,j as W,b as y}from"./three.core-Cmglb0UQ.js";const D="/art/library/";function N(){const e=new V,a=new Map;function f(s){return a.has(s)||a.set(s,e.loadAsync(D+s)),a.get(s)}function m(){for(const s of a.values())s.then(l=>l.dispose(),()=>{});a.clear()}return{load:f,dispose:m}}async function q(e){const a=await fetch(D+e);if(!a.ok)throw Error(e+" "+a.status);return a}async function T(){const e=await(await q("mesh.bin.gz")).arrayBuffer();return new DataView(e).getUint16(0)!==8075?e:new Response(new Blob([e]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()}async function E(e,a,f,m,s=!1){const l=await m("light.webp"),g=new _;g.scale.z=-1,e.add(g);let d=0;await Promise.all(a.map(async({vertices:w,indices:o,material:t})=>{if(s&&t.name.startsWith("Platform_")){d+=w*28+o*4;return}const r=new A,i=new k(new Float32Array(f,d,w*7),7);d+=w*28,r.setAttribute("position",new b(i,3,0)),r.setAttribute("uv",new b(i,2,3)),r.setAttribute("lightUV",new b(i,2,5)),r.setIndex(new P(new Uint32Array(f,d,o),1)),d+=o*4;const[c,n]=await Promise.all([t.base&&m(t.base),t.glow&&m(t.glow)]);for(const v of[c,n])v&&(v.wrapS=v.wrapT=j);const u=t.name.startsWith("M_Line"),h=t.name==="shuye_mat",S=new C({transparent:u||h,depthWrite:!u&&!h,blending:u?F:R,side:B,uniforms:{albedo:{value:c||null},glow:{value:n||null},baked:{value:l},tint:{value:new M(...t.color)},emission:{value:new M(...t.emit)}},vertexShader:`
        attribute vec2 lightUV;
        varying vec2 st, lm; varying vec3 world;
        void main(){
          world=position;
          st=uv*vec2(${t.uv[0]},${t.uv[1]})+vec2(${t.uv[2]},${t.uv[3]}); lm=lightUV;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,fragmentShader:`
        uniform sampler2D albedo, baked, glow;
        uniform vec3 tint, emission;
        varying vec2 st,lm; varying vec3 world;
        void main(){
          vec4 tex=${c?"texture2D(albedo,st)":"vec4(1.)"};
          vec3 lit=lm.x<0.?vec3(1.):vec3(.37)+sqrt(texture2D(baked,lm).rgb)*1.10;
          vec3 color=tex.rgb*tint*lit;
          ${n?"color+=texture2D(glow,st).rgb*emission*.36;":""}
          gl_FragColor=vec4(color,${u?"tex.a*.08*(1.-smoothstep(4.,30.,abs(world.x)))*smoothstep(0.,50.,world.y+5.)":h?"tex.a":"1."});
        }`}),p=new W(r,S);p.name=t.name,g.add(p)}))}function L(e){const a=new A;a.setAttribute("position",new I(e.vertices,3)),a.setIndex(e.indices),a.computeVertexNormals();const f=Math.ceil(e.rate*e.life[1]),m=new U({color:new x(...e.color),side:B}),s=new $(a,m,f);s.frustumCulled=!1;const l=new z,g=Array.from({length:f},(d,w)=>{const o=()=>y.seededRandom();y.seededRandom(32+w*101);const t=o()*2*Math.PI,r=Math.sqrt(o())*e.radius,i=([c,n])=>c+(n-c)*o();return s.setColorAt(w,new x(1+o()*.7,1+o()*2,1+o()*.4)),{x:r*Math.cos(t),z:r*Math.sin(t),life:i(e.life),size:i(e.size),angle:t}});return{group:s,update(d){s.visible&&(g.forEach(({x:w,z:o,life:t,size:r,angle:i},c)=>{const n=(d+c/e.rate)%e.life[1],u=n*1.7+i;l.position.set(e.pos[0]+w+Math.sin(u)*3,Math.max(4,e.pos[1]-e.gravity*n*n*.27),-e.pos[2]+o+n*e.force+Math.cos(u)*2),l.rotation.set(u,i+n*e.spin*.4,i+Math.sin(u)),l.scale.setScalar(r*Math.max(0,Math.min(1,n*3,(t-n)*2))),l.updateMatrix(),s.setMatrixAt(c,l.matrix)}),s.instanceMatrix.needsUpdate=!0)}}}export{T as a,E as e,q as g,L as p,N as t};
