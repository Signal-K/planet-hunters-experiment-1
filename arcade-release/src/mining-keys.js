/* One keyboard binding for the existing mining controls; no game physics here. */
(function(global){
'use strict';
const directions=Object.freeze({ArrowLeft:['x',-1],KeyA:['x',-1],ArrowRight:['x',1],KeyD:['x',1],ArrowUp:['y',-1],KeyW:['y',-1],ArrowDown:['y',1],KeyS:['y',1]});
const editable=e=>!!e?.closest?.('input,textarea,select,[role="textbox"],[contenteditable]:not([contenteditable="false"])')||!!e?.isContentEditable;
function bind({horizontal,vertical,fire,releaseFire,cancelFire},win=window,doc=document){
 const held=new Map(),active={x:0,y:0};let shooting=false;
 const apply=axis=>{
   let value=0;for(const [a,v] of held.values())if(a===axis)value=v;
   if(value!==active[axis]){active[axis]=value;(axis==='x'?horizontal:vertical)(value)}
 };
 const clear=()=>{
   held.clear();active.x=active.y=0;horizontal(0);vertical(0);
   shooting=false;cancelFire();
 };
 const down=e=>{
   const code=e.code,dir=directions[code];
   if(!dir&&code!=='Space'||e.ctrlKey||e.altKey||e.metaKey||e.isComposing||editable(e.target))return;
   e.preventDefault();
   // Auto-repeat after blur/pause must not silently restore a cleared input.
   if(e.repeat)return;
   if(dir){if(!held.has(code)){held.set(code,dir);apply(dir[0])}}
   else if(!shooting){shooting=true;fire()}
 };
 const up=e=>{
   const dir=directions[e.code];
   if(dir&&held.delete(e.code)){e.preventDefault();apply(dir[0])}
   if(e.code==='Space'&&shooting){e.preventDefault();shooting=false;releaseFire()}
 };
 const focus=e=>{if(editable(e.target))clear()};
 win.addEventListener('keydown',down);win.addEventListener('keyup',up);
 win.addEventListener('blur',clear);win.addEventListener('pagehide',clear);
 doc.addEventListener('visibilitychange',clear);doc.addEventListener('focusin',focus);
 return ()=>{win.removeEventListener('keydown',down);win.removeEventListener('keyup',up);win.removeEventListener('blur',clear);win.removeEventListener('pagehide',clear);doc.removeEventListener('visibilitychange',clear);doc.removeEventListener('focusin',focus);clear()};
}
global.LandnamMiningKeys=Object.freeze({bind});
})(globalThis);
