// Verify semantic CSS equality in emitted artifacts, including inlined construction styles.
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const postcss=require(path.join(process.env.NODE_DEPENDENCIES,'postcss'));
const [before,after]=process.argv.slice(2);
function shape(n){return [n.type,n.selector,n.name,n.params,n.prop,n.value,n.important||false,n.text,n.nodes?.map(shape)]}
function eq(a,b,name){assert.deepEqual(shape(postcss.parse(a)),shape(postcss.parse(b)),name)}
const read=(root,f)=>fs.readFileSync(path.join(root,f),'utf8');
for(const f of ['mission-ui/first-guide.css','mission-ui/sequence.css','mission-ui/theme.css'])eq(read(before,f),read(after,f),f);
const blocks=(root)=>Array.from(read(root,'onboarding/index.html').matchAll(/<style>([\s\S]*?)<\/style>/g),m=>m[1]);const old=blocks(before),fresh=blocks(after);assert.equal(old.length,2);assert.equal(old.length,fresh.length);for(let i=0;i<old.length;i++)eq(old[i],fresh[i],'inline style '+i);
console.log('PASS emitted CSS all five rule trees, selectors, values, priorities and order equivalent.');
