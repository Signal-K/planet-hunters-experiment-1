import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {readLevel,syncLevelMirrors} from '../src/read-level.mjs';
import {compileLevel,LEVEL_IDS} from '../src/level-compiler.mjs';
const project=new URL('../../',import.meta.url);
const meta=JSON.parse(fs.readFileSync(new URL('../src/mission-presentation.json',import.meta.url)));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'landnam-ssjson-'));
const root=pathToFileURL(tmp+'/');
try{
 fs.mkdirSync(path.join(tmp,'content/levels'),{recursive:true});
 for(const id of LEVEL_IDS)for(const ext of ['json','ssjson'])fs.copyFileSync(new URL('content/levels/'+id+'.'+ext,project),new URL('content/levels/'+id+'.'+ext,root));
 syncLevelMirrors(root,LEVEL_IDS);
 const id=LEVEL_IDS[0],source=new URL('content/levels/'+id+'.ssjson',root),mirror=new URL('content/levels/'+id+'.json',root);
 const old=readLevel(root,id);const text=fs.readFileSync(source,'utf8');
 let edited=text.replace('"quantity": 2','"quantity": 3').replace('"speed": 28','"speed": 35');
 assert.notEqual(text,edited);fs.writeFileSync(source,edited);
 assert.equal(compileLevel(readLevel(root,id),meta[id]).goal.iron,3);
 assert.equal(compileLevel(readLevel(root,id),meta[id]).speed,35);
 assert.throws(()=>syncLevelMirrors(root,LEVEL_IDS),/mirror drift/);
 assert.deepEqual(JSON.parse(fs.readFileSync(mirror,'utf8')),old);
 syncLevelMirrors(root,LEVEL_IDS,{write:true});assert.equal(JSON.parse(fs.readFileSync(mirror,'utf8')).actions.find(a=>a.operation==='ore-goal').parameters.quantity,3);
 fs.unlinkSync(source);assert.equal(compileLevel(readLevel(root,id),meta[id]).goal.iron,3);
 fs.writeFileSync(source,edited.replace('"id": "lunar-first-haul"','"id": "wrong"'));
 assert.throws(()=>readLevel(root,id),/wrapper id/);
 console.log('PASS actual SSJSON source overrides old mirror, editable quota/speed compile, explicit drift check/sync, legacy JSON compatibility, wrong identity rejected');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
