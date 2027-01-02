/** SSJSON 0.1 — dependency-free authoring syntax, never executable. */
export const FORMAT = 'ssjson/0.1';
export const VERSION = '0.1.0';
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NAMESPACE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const REF = /^(?:context|spawns|result)\.[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)*$/;
const KINDS = new Set(['mission','level','scene','workflow','entity','component']);
const FIELDS = new Set(['$format','id','kind','extends','title','description','type','sceneId','playable','repeatable','locations','locationRules','spawns','vehicles','goal','actions','cargo','nextScene','availability','timer','runtime','assetId','parameters','nodes']);
const BLOCKED = new Set(['__proto__','prototype','constructor','$ref']);
const object = x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const owns = (x,k)=>Object.prototype.hasOwnProperty.call(x,k);
export const isReference = x=>object(x)&&Object.keys(x).length===1&&typeof x.$ref==='string'&&REF.test(x.$ref);
const invalid = (path,msg)=>{throw new TypeError(path+': '+msg)};
const exact = (x,allowed,path)=>{
  if(!object(x)||isReference(x))invalid(path,'expected object');
  for(const key of Object.keys(x))if(!allowed.includes(key))invalid(path+'.'+key,'unknown property');
};
function parser(source) {
  if(typeof source!=='string'||source.length>2_000_000)throw new TypeError('SSJSON source must be a string up to 2,000,000 characters');
  let i=0;
  function fail(message){
    const before=source.slice(0,i), line=before.split('\n').length,column=i-before.lastIndexOf('\n');
    throw new SyntaxError(`${message} at line ${line}, column ${column}`);
  }
  function skip(){while(i<source.length){if(/[\x20\t\r\n]/.test(source[i]))i++;else if(source[i]==='#'){while(i<source.length&&source[i]!=='\n'&&source[i]!=='\r')i++;}else break;}}
  function string(){
    const start=i++;for(;i<source.length;i++){
      if(source[i]==='\\'){i++;continue}
      if(source[i]==='"'){i++;try{return JSON.parse(source.slice(start,i));}catch{fail('Invalid JSON string')}}
      if(source.charCodeAt(i)<32)fail('Unescaped control character');
    }fail('Unterminated string');
  }
  function value(depth=0){
    if(depth>64)fail('Maximum nesting depth is 64');
    skip();const c=source[i];
    if(c==='"')return string();
    if(c==='{'){
      i++;skip();const out={};
      if(source[i]==='}'){i++;return out}
      while(true){
        skip();if(source[i]!=='"')fail('Expected quoted object key');
        const key=string();if(BLOCKED.has(key)||owns(out,key))fail('Duplicate or reserved object key '+key);
        skip();if(source[i++]!==':')fail('Expected colon');
        out[key]=value(depth+1);skip();
        if(source[i]==='}'){i++;return out}
        if(source[i++]!==',')fail('Expected comma or closing brace');
      }
    }
    if(c==='['){
      i++;skip();const out=[];
      if(source[i]===']'){i++;return out}
      while(true){
        out.push(value(depth+1));skip();
        if(source[i]===']'){i++;return out}
        if(source[i++]!==',')fail('Expected comma or closing bracket');
      }
    }
    if(c==='$'){
      i++;const match=/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+/.exec(source.slice(i));
      if(!match||!REF.test(match[0]))fail('Invalid scoped reference');
      i+=match[0].length;return {$ref:match[0]};
    }
    for(const [literal,result] of [['true',true],['false',false],['null',null]])if(source.startsWith(literal,i)){i+=literal.length;return result;}
    const num=/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(source.slice(i));
    if(num){i+=num[0].length;const n=Number(num[0]);if(!Number.isFinite(n)||(Number.isInteger(n)&&!Number.isSafeInteger(n)))fail('Number outside safe finite range');return n;}
    fail('Expected JSON value or scoped reference');
  }
  const result=value();skip();if(i!==source.length)fail('Unexpected trailing content');return result;
}
const text=(x,path)=>{if(typeof x!=='string'||!x.length)invalid(path,'expected nonempty string')};
const bool=(x,path)=>{if(typeof x!=='boolean')invalid(path,'expected boolean')};
const strings=(x,path)=>{if(!Array.isArray(x)||x.some(v=>typeof v!=='string'||!v.length)||new Set(x).size!==x.length)invalid(path,'expected unique nonempty strings')};
const stringOrRef=(x,path)=>{if(!isReference(x))text(x,path)};
const positiveInt=(x,path)=>{if(!Number.isSafeInteger(x)||x<=0)invalid(path,'expected positive integer')};
const qualified=x=>typeof x==='string'&&x.split('/').length===2&&NAMESPACE.test(x.split('/')[0])&&ID.test(x.split('/')[1]);
const qualifiedId=(x,path)=>{if(!qualified(x))invalid(path,'expected namespace/id')};
function data(x,path,allowRefs=true,depth=0,active=new Set()){
  if(depth>64)invalid(path,'maximum data nesting depth is 64');
  if(x===null||typeof x==='string'||typeof x==='boolean')return;
  if(typeof x==='number'){if(!Number.isFinite(x)||(Number.isInteger(x)&&!Number.isSafeInteger(x)))invalid(path,'unsafe number');return;}
  if(isReference(x)){if(!allowRefs)invalid(path,'runtime payload cannot contain symbolic references');return;}
  if(Array.isArray(x)){
    if(active.has(x))invalid(path,'cyclic object');active.add(x);
    x.forEach((v,i)=>data(v,path+'['+i+']',allowRefs,depth+1,active));active.delete(x);return;
  }
  if(object(x)){
    if(active.has(x))invalid(path,'cyclic object');active.add(x);
    for(const [key,v] of Object.entries(x)){if(BLOCKED.has(key))invalid(path+'.'+key,'reserved key');data(v,path+'.'+key,allowRefs,depth+1,active);}
    active.delete(x);
    return;
  }invalid(path,'not JSON data');
}
function instant(x,path){
  if(typeof x!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().replace('.000Z','Z')!==x)invalid(path,'expected UTC ISO 8601 whole-second timestamp');
}
function parameters(x,path){
  if(!object(x)||isReference(x))invalid(path,'expected object');
  data(x,path);
}
function sceneNodes(nodes){
  if(!Array.isArray(nodes)||nodes.length>1024)invalid('nodes','expected at most 1024 authored nodes');
  const index=new Map;
  nodes.forEach((node,i)=>{
    const p='nodes['+i+']';exact(node,['id','definition','parent','assetId','transform','parameters'],p);
    if(typeof node.id!=='string'||!ID.test(node.id)||index.has(node.id))invalid(p+'.id','expected unique stable node id');
    qualifiedId(node.definition,p+'.definition');
    if(!owns(node,'parent')||(node.parent!==null&&(typeof node.parent!=='string'||!ID.test(node.parent))))invalid(p+'.parent','expected null or node id');
    if(owns(node,'assetId'))qualifiedId(node.assetId,p+'.assetId');
    if(owns(node,'parameters'))parameters(node.parameters,p+'.parameters');
    if(owns(node,'transform')){
      exact(node.transform,['position','rotation','scale'],p+'.transform');
      for(const [key,v] of Object.entries(node.transform)){
        if(!Array.isArray(v)||v.length!==3||v.some(n=>typeof n!=='number'||!Number.isFinite(n)||(key==='scale'&&n<=0)))invalid(p+'.transform.'+key,'expected finite numeric triple; scale positive');
      }
    }
    index.set(node.id,node);
  });
  // Membership is independent of definition inheritance.
  const active=new Set,depths=new Map;
  function visit(id){
    if(active.has(id))invalid('nodes.'+id,'parent cycle');
    if(depths.has(id))return depths.get(id);
    const node=index.get(id);if(!node)invalid('nodes.'+id,'missing parent node');
    active.add(id);const depth=node.parent===null?0:visit(node.parent)+1;
    if(depth>64)invalid('nodes.'+id,'parent depth exceeds 64');
    active.delete(id);depths.set(id,depth);return depth;
  }
  for(const id of index.keys())visit(id);
}
export function validateSSJSON(doc){
  if(!object(doc)||isReference(doc))invalid('document','expected object');
  for(const key of Object.keys(doc))if(!FIELDS.has(key))invalid(key,'unknown property');
  if(doc.$format!==FORMAT)invalid('$format','expected '+FORMAT);
  if(typeof doc.id!=='string'||!ID.test(doc.id))invalid('id','expected lower-case kebab id');
  if(!KINDS.has(doc.kind))invalid('kind','expected mission, level, scene, workflow, entity or component');
  if(owns(doc,'extends')&&(typeof doc.extends!=='string'||!(ID.test(doc.extends)||qualified(doc.extends))))invalid('extends','expected id or namespace/id');
  for(const key of ['title','description','type','sceneId'])if(owns(doc,key)&&doc[key]!==null)text(doc[key],key);
  for(const key of ['playable','repeatable'])if(owns(doc,key))bool(doc[key],key);
  if(owns(doc,'locations')&&doc.locations!==null)strings(doc.locations,'locations');
  if(owns(doc,'locationRules')&&doc.locationRules!==null){exact(doc.locationRules,['include','exclude'],'locationRules');for(const [key,v] of Object.entries(doc.locationRules))strings(v,'locationRules.'+key);}
  if(owns(doc,'spawns')&&doc.spawns!==null){exact(doc.spawns,['deposits','hazards'],'spawns');if(owns(doc.spawns,'deposits')&&!isReference(doc.spawns.deposits))strings(doc.spawns.deposits,'spawns.deposits');if(owns(doc.spawns,'hazards')){if(!object(doc.spawns.hazards)||isReference(doc.spawns.hazards))invalid('spawns.hazards','expected object');for(const [k,v] of Object.entries(doc.spawns.hazards))bool(v,'spawns.hazards.'+k);}}
  if(owns(doc,'vehicles')&&doc.vehicles!==null){exact(doc.vehicles,['type','model'],'vehicles');for(const [k,v] of Object.entries(doc.vehicles))stringOrRef(v,'vehicles.'+k);}
  if(owns(doc,'goal')&&doc.goal!==null){exact(doc.goal,['material','quantity'],'goal');if(owns(doc.goal,'material'))stringOrRef(doc.goal.material,'goal.material');if(owns(doc.goal,'quantity')){if(!isReference(doc.goal.quantity))positiveInt(doc.goal.quantity,'goal.quantity');}}
  for(const key of ['actions','cargo'])if(owns(doc,key)&&doc[key]!==null){if(!object(doc[key])||isReference(doc[key]))invalid(key,'expected data object');data(doc[key],key);}
  if(owns(doc,'nextScene')&&doc.nextScene!==null&&!isReference(doc.nextScene)){
    if(!Array.isArray(doc.nextScene))invalid('nextScene','expected route array or reference');
    doc.nextScene.forEach((v,i)=>{const p='nextScene['+i+']';exact(v,['scene','to','location'],p);stringOrRef(v.scene,p+'.scene');for(const key of ['to','location'])if(owns(v,key))stringOrRef(v[key],p+'.'+key);});
  }
  if(owns(doc,'availability')&&doc.availability!==null){const a=doc.availability;exact(a,['startsAt','endsAt'],'availability');for(const [k,v] of Object.entries(a))instant(v,'availability.'+k);if(a.startsAt&&a.endsAt&&a.endsAt<=a.startsAt)invalid('availability','end must follow start');}
  if(owns(doc,'timer')&&doc.timer!==null){exact(doc.timer,['durationSeconds'],'timer');positiveInt(doc.timer.durationSeconds,'timer.durationSeconds');}
  if(owns(doc,'assetId')&&doc.assetId!==null)qualifiedId(doc.assetId,'assetId');
  if(owns(doc,'parameters')&&doc.parameters!==null)parameters(doc.parameters,'parameters');
  if(owns(doc,'nodes')){
    if(doc.kind!=='scene')invalid('nodes','only scene definitions own scene membership');
    sceneNodes(doc.nodes);
  }
  if(owns(doc,'runtime')){
    if(owns(doc,'extends'))invalid('runtime','legacy runtime wrapper cannot inherit a template implicitly');
    if(!object(doc.runtime))invalid('runtime','expected legacy object');
    data(doc.runtime,'runtime',false);
  }
  data(doc,'document');return doc;
}
export function parseSSJSON(source){return validateSSJSON(parser(source));}
export function readAuthoringJSON(source,{namespace,expectedKind}={}){
  if(namespace!==undefined&&!NAMESPACE.test(namespace))invalid('namespace','invalid namespace');
  // Legacy JSON remains exactly the old adapter's JSON.parse contract.
  let plain;try{plain=JSON.parse(source);}catch{}
  if(plain!==undefined&&(!object(plain)||!owns(plain,'$format')))return plain;
  const doc=parseSSJSON(source);
  if(expectedKind&&doc.kind!==expectedKind)invalid('kind','expected '+expectedKind);
  if(!owns(doc,'runtime'))invalid('runtime','template metadata is not executable gameplay');
  if(doc.runtime.id!==undefined&&String(doc.runtime.id)!==doc.id)invalid('runtime.id','wrapper id must match legacy payload');
  return doc.runtime;
}
const clone=x=>JSON.parse(JSON.stringify(x));
function merge(parent,child){
  if(isReference(parent)||isReference(child)||!object(parent)||!object(child))return clone(child);
  const result=clone(parent);
  for(const [key,value] of Object.entries(child))result[key]=owns(result,key)?merge(result[key],value):clone(value);
  return result;
}
export function resolveSSJSON(documents,qualifiedId){
  if(!Array.isArray(documents)||documents.length>4096)invalid('catalog','expected at most 4096 documents');
  const index=new Map,stack=new Set,cache=new Map;
  const depths=new Map;
  for(const entry of documents){
    if(!entry||typeof entry.namespace!=='string'||!NAMESPACE.test(entry.namespace))invalid('namespace','invalid namespace');
    const doc=validateSSJSON(entry.document),id=entry.namespace+'/'+doc.id;
    if(index.has(id))invalid(id,'duplicate document id');index.set(id,doc);
  }
  function resolve(id){
    if(cache.has(id))return cache.get(id);
    if(stack.has(id))invalid(id,'inheritance cycle');
    const doc=index.get(id);if(!doc)invalid(id,'missing document');
    if(stack.size>64)invalid(id,'inheritance depth exceeds 64');
    stack.add(id);let result=clone(doc),depth=0;
    if(doc.extends){
      const parentId=doc.extends.includes('/')?doc.extends:id.split('/')[0]+'/'+doc.extends;
      const parent=resolve(parentId);
      depth=depths.get(parentId)+1;if(depth>64)invalid(id,'inheritance depth exceeds 64');
      if(parent.kind!==doc.kind)invalid(id,'parent kind differs');
      if(owns(parent,'runtime'))invalid(id,'cannot inherit a legacy runtime payload');
      result=merge(parent,doc);result.id=doc.id;result.kind=doc.kind;result.$format=FORMAT;delete result.extends;
    }
    stack.delete(id);validateSSJSON(result);depths.set(id,depth);cache.set(id,result);return result;
  }
  // Validate complete catalog, not only a requested descendant.
  for(const id of index.keys())resolve(id);
  for(const [id,doc] of cache){
    if(doc.kind==='scene'&&doc.nodes)for(const node of doc.nodes){
      const definition=cache.get(node.definition);
      if(!definition||!['entity','component'].includes(definition.kind))invalid(id+'.nodes.'+node.id,'missing entity/component definition '+node.definition);
    }
  }
  return clone(resolve(qualifiedId));
}
