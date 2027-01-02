import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const root=path.resolve(process.argv[2]),base=path.resolve(process.argv[3]);
const {meshContract,meshAliases}=await import(pathToFileURL(root+'/arcade-core/mesh-contract.js'));
const {decodeMeshPayload,canonicalMeshPath,loadSceneMesh}=await import(pathToFileURL(root+'/arcade-core/mesh-loader.js'));
const sha=b=>createHash('sha256').update(Buffer.from(b)).digest('hex');
const buffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const native=globalThis.DecompressionStream;
assert.equal(Object.keys(meshContract).length,7);
for(const [key,expected] of Object.entries(meshContract)){
 const payload=fs.readFileSync(root+key+'.f32.gz'),old=fs.readFileSync(base+key+'.f32');
 assert.equal(sha(old),expected.sha256);assert.deepEqual(gunzipSync(payload),old);
 globalThis.DecompressionStream=native;
 assert.equal(sha(await decodeMeshPayload(buffer(payload),expected)),expected.sha256);
 globalThis.DecompressionStream=undefined;
 assert.equal(sha(await decodeMeshPayload(buffer(payload),expected)),expected.sha256);
 // Native decoder rejecting valid bytes must fall through to equivalent JS.
 globalThis.DecompressionStream=class {constructor(){throw Error('native unavailable')}};
 assert.equal(sha(await decodeMeshPayload(buffer(payload),expected)),expected.sha256);
 assert.equal(sha(await decodeMeshPayload(buffer(old),expected)),expected.sha256);
 const damaged=Buffer.from(payload);damaged[damaged.length-8]^=1;
 await assert.rejects(decodeMeshPayload(buffer(damaged),expected),/trailer/);
 await assert.rejects(decodeMeshPayload(buffer(payload.subarray(0,100)),expected),/size/);
 console.log('exact native, JS-only, native-error fallback, HTTP-decoded raw and invalid-data rejection',key);
}
globalThis.DecompressionStream=native;
for(const [key,target] of Object.entries(meshAliases))assert.equal(canonicalMeshPath(key),target);
assert.equal(canonicalMeshPath('./fuel-packets/earth-surface','http://127.0.0.1:8757/onboarding/'),'/onboarding/fuel-packets/earth-surface');
assert.throws(()=>canonicalMeshPath('https://other.invalid/a'),/Unknown/);
assert.throws(()=>canonicalMeshPath('/unknown'),/Unknown/);
// Deterministic transport unit fixture: one transient failed request retries
// the same immutable path, no ignored corruption and no raw copy fetch.
const key=Object.keys(meshContract)[0],bytes=fs.readFileSync(root+key+'.f32.gz');let calls=[];
globalThis.fetch=async (url,opts)=>{calls.push([url,opts]);return calls.length===1?new Response('',{status:503}):new Response(bytes)};
assert.equal(sha(await loadSceneMesh(key)),meshContract[key].sha256);
assert.deepEqual(calls,[[key+'.f32.gz',{}],[key+'.f32.gz',{cache:'reload'}]]);
console.log('PASS 7 exact immutable mesh contracts + relative paths/aliases + one retry');
