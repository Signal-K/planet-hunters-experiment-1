import {readFileSync} from 'node:fs';import {runInNewContext} from 'node:vm';import assert from 'node:assert/strict';
const context={globalThis:{}};runInNewContext(readFileSync('arcade-release/src/mining-keys.js','utf8'),context);const bind=context.globalThis.LandnamMiningKeys.bind;
const win=new EventTarget(),doc=new EventTarget();let x=0,y=0,fire=0,release=0,cancel=0;const clean=bind({horizontal:v=>x=v,vertical:v=>y=v,fire:()=>fire++,releaseFire:()=>release++,cancelFire:()=>cancel++},win,doc);
function key(type,code,props={}){const e=new Event(type,{cancelable:true});Object.defineProperty(e,'code',{value:code});for(const [k,v] of Object.entries(props))Object.defineProperty(e,k,{value:v});win.dispatchEvent(e);return e.defaultPrevented}
for(const [code,a,v] of [['KeyA','x',-1],['KeyD','x',1],['KeyW','y',-1],['KeyS','y',1],['ArrowLeft','x',-1],['ArrowRight','x',1],['ArrowUp','y',-1],['ArrowDown','y',1]]){assert(key('keydown',code));assert.equal(a==='x'?x:y,v);assert(key('keyup',code));assert.equal(a==='x'?x:y,0)}
key('keydown','KeyA');key('keydown','ArrowLeft');key('keyup','KeyA');assert.equal(x,-1);key('keyup','ArrowLeft');assert.equal(x,0);
key('keydown','KeyA');key('keydown','KeyD');assert.equal(x,1);key('keyup','KeyD');assert.equal(x,-1);key('keyup','KeyA');assert.equal(x,0);
key('keydown','KeyW');key('keydown','KeyD');assert.equal(x,1);assert.equal(y,-1);key('keyup','KeyW');assert.equal(x,1);assert.equal(y,0);key('keyup','KeyD');
const editable={closest:()=>true};assert(!key('keydown','KeyA',{target:editable}));assert(!key('keydown','Space',{target:editable}));assert(!key('keydown','KeyA',{ctrlKey:true}));assert.equal(x,0);
assert(key('keydown','Space'));assert.equal(fire,1);key('keydown','Space',{repeat:true});assert.equal(fire,1);key('keyup','Space');assert.equal(release,1);
key('keydown','KeyD');key('keydown','Space');win.dispatchEvent(new Event('blur'));assert.equal(x,0);assert.equal(y,0);assert.equal(cancel,1);key('keyup','Space');assert.equal(release,1);
key('keydown','KeyD',{repeat:true});assert.equal(x,0);
key('keydown','KeyW');doc.dispatchEvent(new Event('visibilitychange'));assert.equal(y,0);clean();key('keydown','KeyD');assert.equal(x,0);
console.log('PASS eight movement keys, opposite fallback, simultaneous alias/diagonal, text/shortcut protection, charge hold/release, blur/visibility/cleanup, no repeat resurrection.');
