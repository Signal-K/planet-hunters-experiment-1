// Both existing renderers use the same immutable vertex payload contract.
// A scene's distinct JSON metadata and all camera/material/geometry behavior
// stay in the original renderer; this module only loads exact packed floats.
import { meshContract, meshAliases } from './mesh-contract.js';

const crcTable = Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++) n=(n&1)?0xedb88320^(n>>>1):n>>>1;
  return n>>>0;
});
function crc32(bytes) {
  let c=0xffffffff;
  for(let i=0;i<bytes.length;i++)c=crcTable[(c^bytes[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}
export function canonicalMeshPath(path,base=globalThis.document?.baseURI??'https://landnam.invalid/') {
  const url=new URL(path,base), origin=new URL(base).origin;
  if(url.origin!==origin||url.search||url.hash)throw Error('Unknown scene mesh');
  const canonical=meshAliases[url.pathname]??url.pathname;
  if(!Object.hasOwn(meshContract,canonical))throw Error('Unknown scene mesh');
  return canonical;
}
async function verifyRaw(bytes,expected) {
  if(bytes.byteLength!==expected.bytes||crc32(bytes)!==expected.crc32)
    throw Error('Scene mesh checksum mismatch');
  if(globalThis.crypto?.subtle){
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    if(hex!==expected.sha256)throw Error('Scene mesh hash mismatch');
  }
  return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
}
export async function decodeMeshPayload(payload,expected) {
  const bytes=new Uint8Array(payload), gzip=bytes[0]===31&&bytes[1]===139;
  if(!gzip)return verifyRaw(bytes,expected); // HTTP Content-Encoding may already decompress.
  // Fixed known compressed length and header/trailer bounds prevent excessive
  // allocation or interpreting an HTML error page as floats.
  if(bytes.length!==expected.gzipBytes||bytes.length<18)throw Error('Scene mesh packet size mismatch');
  const trailer=new DataView(bytes.buffer,bytes.byteOffset+bytes.length-8,8);
  if(trailer.getUint32(0,true)!==expected.crc32||trailer.getUint32(4,true)!==expected.bytes)
    throw Error('Scene mesh gzip trailer mismatch');
  if(typeof globalThis.DecompressionStream==='function'){
    try{
      const raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      return await verifyRaw(new Uint8Array(raw),expected);
    }catch{} // Same known bytes, verified again through the local fallback.
  }
  const {gunzipSync}=await import('./vendor/fflate-gunzip-0.8.4.js');
  return verifyRaw(gunzipSync(bytes,{out:new Uint8Array(expected.bytes)}),expected);
}
export async function loadSceneMesh(path) {
  const canonical=canonicalMeshPath(path), expected=meshContract[canonical];
  let last;
  // Preserve failure recovery without shipping a second uncompressed copy:
  // retry the same known immutable URL once, bypassing a stale HTTP cache.
  for(let attempt=0;attempt<2;attempt++){
    try{
      const response=await fetch(canonical+'.f32.gz',attempt?{cache:'reload'}:{});
      if(!response.ok)throw Error('Scene mesh unavailable');
      return await decodeMeshPayload(await response.arrayBuffer(),expected);
    }catch(error){last=error}
  }
  throw new Error('Scene mesh unavailable',{cause:last});
}
