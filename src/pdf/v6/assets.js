// Pinned reference parser assets. Initial setup is explicitly separate from processing.
const MiB=1048576,assetBase='https://raw.githubusercontent.com/BABACHURAN/chirags-toolbox/5624c662bf3d7289bf19c4ed0b282301d2525ed2/assets/';
const specs=[['qpdf.js','c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884',65536],['qpdf.wasm','69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd',2*MiB]];
export const sha256=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
async function readBounded(response,max,signal){
 if(!response.ok)throw Error('engine-download');const n=Number(response.headers.get('Content-Length'));if(n>max)throw Error('engine-asset-cap');
 if(!response.body)throw Error('engine-no-body');const reader=response.body.getReader(),a=new Uint8Array(max);let at=0;
 try{for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;if(at+value.length>max)throw Error('engine-asset-cap');a.set(value,at);at+=value.length;}return a.buffer.slice(0,at);}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function preparePinnedEngine({signal=new AbortController().signal,onProgress=()=>{}}={}){
 const cache=await caches.open('cupe-real-v5-qpdf-pinned-1'),loaded=[];
 for(const [name,expected,max] of specs){signal.throwIfAborted();onProgress({stage:'prepare '+name});const url=assetBase+name;let r=await cache.match(url),b=null;
  if(r){try{b=await readBounded(r,max,signal);if(await sha256(b)!==expected)b=null;}catch(e){signal.throwIfAborted();b=null;}if(!b)await cache.delete(url);}
  if(!b){r=await fetch(url,{signal,cache:'no-store'});b=await readBounded(r,max,signal);if(await sha256(b)!==expected)throw Error('engine-hash-'+name);await cache.put(url,new Response(b));}
  loaded.push(b);
 }return loaded;
}
export async function verifyPinnedAssets(assets){return Array.isArray(assets)&&assets.length===2&&(await Promise.all(specs.map(async([,sha,cap],i)=>assets[i] instanceof ArrayBuffer&&assets[i].byteLength<=cap&&await sha256(assets[i])===sha))).every(Boolean);}
