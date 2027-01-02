// One-time normalization using installed Babel parser/generator and PostCSS.
// This is an auditable transformation, not a build dependency.
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const deps=process.env.NODE_DEPENDENCIES;
if(!deps)throw Error('Set NODE_DEPENDENCIES to an installed node_modules with @babel/parser,@babel/generator,postcss');
const parser=require(path.join(deps,'@babel/parser')),generate=require(path.join(deps,'@babel/generator')).default,postcss=require(path.join(deps,'postcss'));
const old=process.argv[2],out=process.argv[3];
assert(old&&out,'usage normalize-source.cjs BASE_SOURCE DEST_SOURCE');
const runtime='sector-mining/runtime.js',field='sector-mining/field-model.js';
const read=(root,f)=>fs.readFileSync(path.join(root,f),'utf8');
const write=(root,f,v)=>fs.writeFileSync(path.join(root,f),v);
const parse=s=>parser.parse(s,{sourceType:'module'});
const ignored=new Set(['loc','start','end','extra','comments','leadingComments','innerComments','trailingComments','errors','tokens']);
const clean=o=>JSON.stringify(o,(_,v)=>v instanceof Object&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).filter(([k])=>!ignored.has(k))):v);
const original=read(old,runtime);
const cut1=original.indexOf('// These surface profiles'),cut2=original.indexOf('function makeCanvas'),cut3=original.indexOf('// A continuous banked yaw'),cut4=original.indexOf('export async function mountMining');assert(0<cut1&&cut1<cut2&&cut2<cut3&&cut3<cut4);
const pure=original.slice(cut1,cut2)+original.slice(cut3,cut4);
const names=['FIELD_PROFILES','fieldProfile','notificationPriority','fieldScene','stepTurn','cruiseVelocity','seeded','oreLayout','targetAt'];
const importNames=names.filter(n=>n!=='FIELD_PROFILES');
const live=original.slice(0,cut1)+original.slice(cut2,cut3)+original.slice(cut4);
const linked='import { '+importNames.join(', ')+" } from './field-model.js';\nexport { "+names.join(', ')+" } from './field-model.js';\n"+live;
const format=src=>generate(parse(src),{comments:true,compact:false,minified:false,retainLines:false,jsescOption:{minimal:true}}).code+'\n';
const pureFmt=format(pure),liveFmt=format(linked);
assert.equal(clean(parse(pure).program.body),clean(parse(pureFmt).program.body),'pure AST changed');
assert.equal(clean(parse(linked).program.body),clean(parse(liveFmt).program.body),'runtime AST changed');
const origNodes=parse(original).program.body;
const pureSet=new Set(names);
const originalPure=origNodes.filter(n=>n.type==='ExportNamedDeclaration'&&pureSet.has(n.declaration?.id?.name||n.declaration?.declarations?.[0]?.id?.name));
assert.equal(clean(originalPure),clean(parse(pureFmt).program.body),'extracted helper AST changed');
assert.equal(clean(origNodes.filter(n=>!originalPure.includes(n))),clean(parse(liveFmt).program.body.slice(2)),'retained runtime AST changed');
write(out,runtime,liveFmt);write(out,field,pureFmt);
function cssShape(n){return [n.type,n.selector,n.name,n.params,n.prop,n.value,n.important||false,n.text,n.nodes?.map(cssShape)]}
for(const name of ['first-guide.css','onboarding-base.css','onboarding-state.css','sequence.css','theme.css']){
 const file='styles/'+name,root=postcss.parse(read(old,file));const before=JSON.stringify(cssShape(root));
 function tidy(n,level=0){if(n.type==='root'){n.raws.after='\n';n.nodes.forEach(c=>tidy(c,0));return}
   n.raws.before='\n'+'  '.repeat(level);
   if(n.type==='decl'){n.raws.between=': ';return}
   if(n.type==='comment')return;
   if(n.nodes){n.raws.between=' ';n.raws.after='\n'+'  '.repeat(level);n.raws.semicolon=true;n.nodes.forEach(c=>tidy(c,level+1))}
   else if(n.type==='atrule'){n.raws.between='';}
 }
 tidy(root);const dest=root.toString().trimStart();
 assert.equal(JSON.stringify(cssShape(postcss.parse(dest))),before,'selector/value/order changed: '+name);
 write(out,file,dest);
}
console.log('PASS original and extracted JS ASTs equivalent; five CSS parsed selector/values/order/nesting identical.');
