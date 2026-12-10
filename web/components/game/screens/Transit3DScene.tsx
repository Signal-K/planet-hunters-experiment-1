'use client'

import { useEffect, useRef, useState } from 'react'
import type { Target } from '@/lib/data'
import type { RocketLivery } from '@/lib/flight/looks'
import type { FlightState } from '@takeon/flight-engine'

type Vec3 = [number, number, number]
type Mesh = { vertices: Float32Array; count: number; mode: number }

const VERTEX = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
uniform mat4 uMvp;
uniform mat4 uModel;
out vec3 vWorld;
out vec3 vNormal;
void main(){ vec4 p=uModel*vec4(aPosition,1.0); vWorld=p.xyz; vNormal=normalize(mat3(uModel)*aNormal); gl_Position=uMvp*vec4(aPosition,1.0); }`
const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
uniform vec3 uColor;
uniform vec3 uLight;
uniform float uStyle;
uniform float uSeed;
out vec4 outColor;
float hash(vec3 p){ p=fract(p*0.3183099+vec3(.1,.2,.3)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
 vec3 n=normalize(vNormal); float light=.22+.78*max(dot(n,normalize(uLight)),0.0); float grain=noise(vWorld*3.2+uSeed);
 vec3 base=uColor;
 if(uStyle>1.5&&uStyle<2.5){ float land=smoothstep(.53,.65,noise(vWorld*2.1+uSeed)); vec3 ocean=vec3(.025,.16,.34); vec3 ground=vec3(.2,.38,.17); base=mix(ocean,ground,land); float cloud=smoothstep(.72,.82,noise(vWorld*5.0+uSeed+8.)); base=mix(base,vec3(.78,.84,.83),cloud*.5); }
 else if(uStyle>2.5&&uStyle<3.5){ float bands=.5+.5*sin((vWorld.y+uSeed)*24.0+noise(vWorld*2.0)*2.); base=mix(uColor*.58,uColor*1.5,bands); }
 else if(uStyle>3.5){ base=mix(uColor*.6,uColor*1.22,grain); }
 else { base*=mix(.75,1.2,grain); float crater=smoothstep(.72,.81,noise(vWorld*8.0+uSeed)); base*=1.0-crater*.24; }
 outColor=vec4(base*light,1.0);
}`

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Unable to create the travel scene shader')
  gl.shaderSource(shader, source); gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Travel shader failed')
  return shader
}
function program(gl: WebGL2RenderingContext) {
  const p = gl.createProgram()
  if (!p) throw new Error('Unable to create the travel scene')
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VERTEX)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Travel scene failed to link')
  return p
}
function sphere(rows = 24, columns = 32): Mesh {
  const data: number[] = []
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    const point = (u: number, v: number): Vec3 => { const phi = v * Math.PI, theta = u * Math.PI * 2; return [Math.sin(phi)*Math.cos(theta), Math.cos(phi), Math.sin(phi)*Math.sin(theta)] }
    const a=point(x/columns,y/rows), b=point((x+1)/columns,y/rows), c=point(x/columns,(y+1)/rows), d=point((x+1)/columns,(y+1)/rows)
    for (const p of [a,c,b,b,c,d]) data.push(...p,...p)
  }
  return { vertices:new Float32Array(data), count:data.length/6, mode:4 }
}
function cylinder(segments=24, top=.5, bottom=.5): Mesh {
  const data:number[]=[]
  for(let i=0;i<segments;i++) { const a=i/segments*Math.PI*2,b=(i+1)/segments*Math.PI*2; const p1:[number,number,number]=[Math.cos(a)*bottom,-.5,Math.sin(a)*bottom],p2:[number,number,number]=[Math.cos(a)*top,.5,Math.sin(a)*top],p3:[number,number,number]=[Math.cos(b)*bottom,-.5,Math.sin(b)*bottom],p4:[number,number,number]=[Math.cos(b)*top,.5,Math.sin(b)*top]; const n1:[number,number,number]=[Math.cos(a),0,Math.sin(a)],n2:[number,number,number]=[Math.cos(b),0,Math.sin(b)]; for(const [p,n] of [[p1,n1],[p2,n1],[p3,n2],[p3,n2],[p2,n1],[p4,n2]]) data.push(...p,...n) }
  return {vertices:new Float32Array(data),count:data.length/6,mode:4}
}
function cone(segments=24): Mesh {
  const data:number[]=[]
  for(let i=0;i<segments;i++){const a=i/segments*Math.PI*2,b=(i+1)/segments*Math.PI*2;const p1:[number,number,number]=[Math.cos(a),-.5,Math.sin(a)],p2:[number,number,number]=[Math.cos(b),-.5,Math.sin(b)],tip:[number,number,number]=[0,.5,0];for(const p of [p1,tip,p2]){const n=Math.hypot(p[0],.5,p[2]);data.push(...p,p[0]/n,.5/n,p[2]/n)}}
  return {vertices:new Float32Array(data),count:data.length/6,mode:4}
}
function torus(segments=96): Mesh { const data:number[]=[];for(let i=0;i<segments;i++){const a=i/segments*Math.PI*2,b=(i+1)/segments*Math.PI*2;for(const t of [a,b])for(const r of [2.35,2.42]){const p:[number,number,number]=[Math.cos(t)*r,0,Math.sin(t)*r];data.push(...p,0,1,0)}}return{vertices:new Float32Array(data),count:segments*4,mode:3} }
function matIdentity():number[]{return[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}
function multiply(a:number[],b:number[]):number[]{const o=Array(16).fill(0);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o}
function translate(x:number,y:number,z:number):number[]{const m=matIdentity();m[12]=x;m[13]=y;m[14]=z;return m}
function scale(x:number,y:number,z:number):number[]{const m=matIdentity();m[0]=x;m[5]=y;m[10]=z;return m}
function rotateX(a:number):number[]{const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]}
function rotateY(a:number):number[]{const c=Math.cos(a),s=Math.sin(a);return[c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]}
function perspective(fov:number,aspect:number,near:number,far:number):number[]{const f=1/Math.tan(fov/2),nf=1/(near-far);return[f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*nf,-1,0,0,2*far*near*nf,0]}
function lookAt(eye:Vec3,center:Vec3):number[]{const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],norm=(v:Vec3):Vec3=>{const l=Math.hypot(...v)||1;return[v[0]/l,v[1]/l,v[2]/l]},cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];const z=norm(sub(eye,center)),x=norm(cross([0,1,0],z)),y=cross(z,x);return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-x[0]*eye[0]-x[1]*eye[1]-x[2]*eye[2],-y[0]*eye[0]-y[1]*eye[1]-y[2]*eye[2],-z[0]*eye[0]-z[1]*eye[1]-z[2]*eye[2],1]}

const PLANET_COLORS: Record<string,Vec3> = { earth:[.1,.4,.74], moon:[.51,.53,.56], mars:[.72,.23,.12], venus:[.77,.55,.27], mercury:[.48,.43,.39], jupiter:[.67,.48,.3], saturn:[.74,.66,.48], europa:[.63,.75,.83], enceladus:[.78,.86,.94] }
function styleFor(target:Target){if(target.id==='earth')return 2;if(['jupiter','saturn','uranus','neptune'].includes(target.id))return 3;if(['europa','enceladus','titan'].includes(target.id))return 4;return 1}

/** Full 3D transit landscape: lit body, orbit and ship are geometry, not sprites composited over a plane. */
export default function Transit3DScene({target,progress,livery,boosting=false,flightState}: {target:Target;progress:number;livery:RocketLivery;boosting?:boolean;flightState:()=>FlightState|null}) {
  const canvasRef=useRef<HTMLCanvasElement>(null)
  const [rendererError,setRendererError]=useState('')
  const latest=useRef({target,progress,livery,boosting,flightState}); latest.current={target,progress,livery,boosting,flightState}
  useEffect(()=>{
    const canvas=canvasRef.current;if(!canvas)return
    const fail=(reason:string)=>{canvas.dataset.failed='true';canvas.dataset.failureReason=reason;setRendererError(reason)}
    let gl:WebGL2RenderingContext|null
    try{gl=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'})}catch(error){fail(error instanceof Error?`WebGL 2 context error: ${error.message}`:'WebGL 2 context error');return}
    if(!gl){fail('WebGL 2 is unavailable in this browser or device');return}
    let p:WebGLProgram, vao:WebGLVertexArrayObject|null=null, raf=0,disposed=false,rotation=0
    try{p=program(gl)}catch(error){fail(error instanceof Error?`Travel scene shader failed: ${error.message}`:'Travel scene shader failed');return}
    const onContextLost=(event:Event)=>{event.preventDefault();fail('WebGL 2 context was lost during flight')}
    canvas.addEventListener('webglcontextlost',onContextLost)
    const meshes={sphere:sphere(),cylinder:cylinder(),engine:cylinder(24,.26,.36),cone:cone(),ring:torus()}
    const buffers=new Map<Mesh,WebGLBuffer>()
    for(const mesh of Object.values(meshes)){const buffer=gl.createBuffer();if(!buffer)continue;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);buffers.set(mesh,buffer)}
    vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.useProgram(p)
    const pos=gl.getAttribLocation(p,'aPosition'),normal=gl.getAttribLocation(p,'aNormal');gl.bindBuffer(gl.ARRAY_BUFFER,buffers.get(meshes.sphere)!);gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,24,0);gl.enableVertexAttribArray(normal);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,24,12)
    const loc={mvp:gl.getUniformLocation(p,'uMvp'),model:gl.getUniformLocation(p,'uModel'),color:gl.getUniformLocation(p,'uColor'),light:gl.getUniformLocation(p,'uLight'),style:gl.getUniformLocation(p,'uStyle'),seed:gl.getUniformLocation(p,'uSeed')}
    const resize=()=>{const r=canvas.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,Math.floor(r.width*dpr)),h=Math.max(1,Math.floor(r.height*dpr));if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h)}}
    const observer=new ResizeObserver(resize);observer.observe(canvas);resize()
    const stars:Vec3[]=Array.from({length:250},(_,i)=>{const a=i*2.39996,z=2*((i*0.61803398875)%1)-1,r=Math.sqrt(1-z*z);return[Math.cos(a)*r*90,Math.sin(a)*r*90,z*90]})
    const points:number[]=[];for(const s of stars)points.push(s[0],s[1],s[2],0,1,0)
    const starMesh:Mesh={vertices:new Float32Array(points),count:stars.length,mode:gl.POINTS}
    const starBuf=gl.createBuffer()
    if(starBuf){buffers.set(starMesh,starBuf);gl.bindBuffer(gl.ARRAY_BUFFER,starBuf);gl.bufferData(gl.ARRAY_BUFFER,starMesh.vertices,gl.STATIC_DRAW)}
    const drawMesh=(mesh:Mesh,model:number[],vp:number[],color:Vec3,style=0,seed=0,light:Vec3=[-.55,.85,.38])=>{const buffer=buffers.get(mesh);if(!buffer)return;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,24,12);gl.uniformMatrix4fv(loc.model,false,new Float32Array(model));gl.uniformMatrix4fv(loc.mvp,false,new Float32Array(multiply(vp,model)));gl.uniform3fv(loc.color,new Float32Array(color));gl.uniform3fv(loc.light,new Float32Array(light));gl.uniform1f(loc.style,style);gl.uniform1f(loc.seed,seed);gl.drawArrays(mesh.mode,0,mesh.count)}
    const draw=()=>{if(disposed)return;resize();rotation+=.003;const w=canvas.width,h=canvas.height;gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.clearColor(.012,.021,.048,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(p);gl.bindVertexArray(vao)
      const progress=Math.max(0,Math.min(1,latest.current.progress)),flight=latest.current.flightState(),cam:Vec3=[3.4,2.8,11],view=lookAt(cam,[0,0,-7]),proj=perspective(.82,w/h,.1,180),vp=multiply(proj,view)
      // Deep field, rendered as real points with no flat sky card.
      if(starBuf){const starsModel=translate(0,0,(flight?.scroll??0)%40);gl.bindBuffer(gl.ARRAY_BUFFER,starBuf);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,24,12);gl.uniformMatrix4fv(loc.model,false,new Float32Array(starsModel));gl.uniformMatrix4fv(loc.mvp,false,new Float32Array(multiply(vp,starsModel)));gl.uniform3f(loc.color,.58,.72,.96);gl.uniform3f(loc.light,0,1,0);gl.uniform1f(loc.style,0);gl.uniform1f(loc.seed,0);gl.drawArrays(gl.POINTS,0,starMesh.count)}
      const bodyZ=-21+progress*12,bodyRadius=5.8+progress*1.5,target=latest.current.target,color=PLANET_COLORS[target.id]??[.48,.47,.52],style=styleFor(target)
      drawMesh(meshes.sphere,multiply(translate(.25,0,bodyZ),multiply(rotateY(rotation),scale(bodyRadius,bodyRadius,bodyRadius))),vp,color,style,target.orbit)
      // Saturn's ring system and destination orbit are volumetric torus meshes.
      if(target.id==='saturn')drawMesh(meshes.ring,multiply(translate(.25,0,bodyZ),multiply(rotateX(1.27),scale(bodyRadius*.9,bodyRadius*.22,bodyRadius*.9))),vp,[.71,.62,.44],0,0)
      const orbitScale=bodyRadius*1.38;drawMesh(meshes.ring,multiply(translate(.25,0,bodyZ),multiply(rotateX(1.08),scale(orbitScale,orbitScale*.16,orbitScale))),vp,[.17,.76,.91],0,0)
      // Use the simulation's objects: visible rings and debris occupy the same lanes as collisions.
      for(const o of flight?.objects ?? []){if(o.done||o.z<0||o.z>80)continue;const x=o.x*3.1,y=o.y*1.75,z=2.7-o.z*.3,r=Math.max(.18,o.r);if(o.kind==='debris')drawMesh(meshes.sphere,multiply(translate(x,y,z),multiply(rotateY(rotation),scale(r*1.35,r,r))),vp,[.29,.32,.39],1,o.id);else drawMesh(meshes.ring,multiply(translate(x,y,z),multiply(rotateX(Math.PI/2),scale(r*.45,r*.45,r*.45))),vp,[.17,.76,.91],0,o.id)}
      const bob=Math.sin(rotation*2)*.06,rocket=multiply(translate(-.15+(flight?.x??0)*3.1,bob+(flight?.y??0)*1.75,2.7),multiply(rotateX(-Math.PI/2),scale(.68,.68,.68))),hull=hexColor(latest.current.livery.hull).map(channel=>Math.min(1,channel*1.2+.18)) as Vec3;drawMesh(meshes.cylinder,multiply(rocket,multiply(translate(0,0,0),scale(.42,1.55,.42))),vp,hull,0,0,[0,.22,1])
      drawMesh(meshes.cone,multiply(rocket,multiply(translate(0,.78,0),scale(.42,.72,.42))),vp,[.85,.88,.9],0,0,[0,.22,1])
      drawMesh(meshes.engine,multiply(rocket,multiply(translate(0,-.72,0),scale(.23,.38,.23))),vp,[.2,.26,.32],0,0,[0,.22,1])
      for(const side of [-1,1]){drawMesh(meshes.cylinder,multiply(rocket,multiply(translate(side*.48,-.18,0),scale(.17,1.0,.17))),vp,hull,0,0,[0,.22,1]);drawMesh(meshes.cone,multiply(rocket,multiply(translate(side*.48,.38,0),scale(.17,.3,.17))),vp,[...hexColor(latest.current.livery.trim)],0,0,[0,.22,1]);drawMesh(meshes.engine,multiply(rocket,multiply(translate(side*.48,-.75,0),scale(.12,.2,.12))),vp,[.2,.26,.32],0,0,[0,.22,1])}
      const plumeScale=latest.current.boosting?1.45:1;drawMesh(meshes.cone,multiply(rocket,multiply(translate(0,-1.22,0),scale(.2,.8*plumeScale,.2))),vp,latest.current.boosting?[.12,.75,1]:[1,.42,.08],0,rotation)
      raf=requestAnimationFrame(draw)
    }
    canvas.dataset.failed='false';canvas.dataset.failureReason='';canvas.dataset.ready='true';raf=requestAnimationFrame(draw)
    return()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();canvas.removeEventListener('webglcontextlost',onContextLost);gl.deleteProgram(p);for(const buffer of buffers.values())gl.deleteBuffer(buffer);if(vao)gl.deleteVertexArray(vao)}
  },[])
  const flight=flightState()
  if(rendererError){
    const p=Math.max(0,Math.min(1,progress)), shipX=470+(flight?.x??0)*150, shipY=525-(flight?.y??0)*110
    const bodyX=720-p*170, bodyR=125+p*38, color=planetCss(target.id)
    const hazards=(flight?.objects??[]).filter(object=>!object.done&&object.z>=0&&object.z<=80)
    return <div className="transit-renderer-fallback" data-renderer-failure={rendererError} data-testid="transit-renderer-fallback">
      <svg className="transit-fallback-art" viewBox="0 0 1000 800" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${target.name}, rocket, and flight obstacles`}>
        <defs><radialGradient id="fallback-space"><stop stopColor="#152846"/><stop offset="1" stopColor="#030711"/></radialGradient><radialGradient id="fallback-world"><stop stopColor={color}/><stop offset=".72" stopColor={color}/><stop offset="1" stopColor="#101526"/></radialGradient><filter id="fallback-glow"><feGaussianBlur stdDeviation="7" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
        <rect width="1000" height="800" fill="url(#fallback-space)"/>
        {Array.from({length:90},(_,i)=><circle key={`star-${i}`} cx={(i*137+31)%1000} cy={(i*251+17)%800} r={i%11===0?2:1} fill="#b9d4f8" opacity={.25+(i%5)*.12}/>) }
        <ellipse cx={bodyX} cy="405" rx={bodyR*1.48} ry={bodyR*.34} fill="none" stroke="#2bc9e2" strokeWidth="3" opacity=".7" transform={`rotate(-17 ${bodyX} 405)`}/>
        <circle cx={bodyX} cy="405" r={bodyR} fill="url(#fallback-world)" stroke="#b8ccdc" strokeOpacity=".55" strokeWidth="3"/>
        {hazards.map((object,index)=>{const x=500+object.x*205, y=390-object.y*145, r=Math.max(9,object.r*17);return object.kind==='debris'
          ? <g key={`${object.kind}-${index}`}><circle cx={x} cy={y} r={r} fill="#9da8b5" stroke="#e8edf3" strokeWidth="2"/><path d={`M${x-r*.6} ${y-r*.15}l${r*.8} ${-r*.5}m${-r*.1} ${r*.9}l${r*.7} ${r*.25}`} stroke="#526074" strokeWidth="3"/></g>
          : <ellipse key={`${object.kind}-${index}`} cx={x} cy={y} rx={r*1.7} ry={r*.6} fill="none" stroke="#36d8ec" strokeWidth="5" filter="url(#fallback-glow)"/>})}
        <g transform={`translate(${shipX} ${shipY}) rotate(90)`} filter="url(#fallback-glow)">
          <path d="M0 -55 C18 -34 17 15 13 35 L0 28 -13 35 C-17 15 -18 -34 0 -55Z" fill={livery.hull} stroke={livery.trim} strokeWidth="5"/>
          <path d="M-12 12 -35 34 -14 31 M12 12 35 34 14 31" fill={livery.trim} stroke="#d8e6f0" strokeWidth="3"/>
          <path d="M-7 34 0 60 7 34Z" fill={boosting?'#52e6ff':'#ff9b55'}/><circle cy="-8" r="7" fill="#b8efff"/>
        </g>
      </svg>
      <span className="transit-fallback-error" role="status">3D renderer unavailable: {rendererError}</span>
    </div>
  }
  return <canvas ref={canvasRef} className="transit-3d-canvas" data-testid="transit-3d-scene" aria-label={`${target.name} and the rocket in flight`} />
}

function hexColor(value:string):[number,number,number]{const clean=value.replace('#','');return[0,2,4].map(start=>parseInt(clean.slice(start,start+2),16)/255) as [number,number,number]}
function planetCss(id:string):string{return ({earth:'#397bba',moon:'#8b9098',mars:'#d56542',venus:'#c69a5c',mercury:'#7b736d',jupiter:'#bc9468',saturn:'#c5b181',europa:'#b5d0e0',enceladus:'#d5e6f1'} as Record<string,string>)[id]??'#908b88'}
