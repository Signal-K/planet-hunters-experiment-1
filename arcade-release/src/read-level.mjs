import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {readAuthoringJSON} from '../vendor/ssjson/index.mjs';
const parser=new URL('../vendor/ssjson/index.mjs',import.meta.url);
const pin=JSON.parse(fs.readFileSync(new URL('../vendor/ssjson/PIN.json',import.meta.url)));
if(createHash('sha256').update(fs.readFileSync(parser)).digest('hex')!==pin.sha256)throw Error('Shared SSJSON parser integrity mismatch');
const levelURL=(root,id,ext)=>new URL('content/levels/'+id+'.'+ext,root);
export function readLevel(root,id){
 const source=levelURL(root,id,'ssjson'),legacy=levelURL(root,id,'json');
 const data=fs.existsSync(source)?readAuthoringJSON(fs.readFileSync(source,'utf8'),{namespace:'landnam',expectedKind:'level'}):JSON.parse(fs.readFileSync(legacy,'utf8'));
 if(data.id!==id)throw Error('Authoring file identity mismatch: '+id);
 return data;
}
export function syncLevelMirrors(root,ids,{write=false}={}){
 for(const id of ids){
  const source=levelURL(root,id,'ssjson');if(!fs.existsSync(source))continue;
  const legacy=levelURL(root,id,'json'),data=readLevel(root,id);
  const prior=fs.existsSync(legacy)?JSON.parse(fs.readFileSync(legacy,'utf8')):null;
  if(JSON.stringify(prior)!==JSON.stringify(data)){
   if(!write)throw Error('Generated JSON mirror drift: '+id+'; sync SSJSON first');
   const temp=new URL(legacy.href+'.tmp');fs.writeFileSync(temp,JSON.stringify(data,null,2)+'\n');fs.renameSync(temp,legacy);
  }
 }
}
