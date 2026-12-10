// PDF-R1: one disposable document session, no per-image phase loop or rehashing.
// Trusted pinned QPDF adapter only. Logical caps and post-phase WASM observation
// do not constitute a physical memory cap. No lossy transformations.
import {inspectPdfJson,sameInventory} from '../integration/pdf-inspect.js';
export const MiB=1048576;
export const limits=Object.freeze({inputBytes:16*MiB,inspectionBytes:4*MiB,wasmBytes:160*MiB,pages:500});
export const assetPins=Object.freeze({js:'c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884',wasm:'69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd'});
const extraProtected=new Set(['/Outlines','/Names','/Metadata','/PieceInfo','/PresSteps','/Perms','/SpiderInfo','/Threads','/OutputIntents','/MarkInfo','/PageLabels','/AF','/DSS','/Collection','/ViewerPreferences','/Dur','/Trans','/AA','/AlternatePresentations','/Extensions','/Requirements','/Legal','/SeparationInfo','/VP','/Measure']);
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
function inspect(json){
 const inv=inspectPdfJson(json);const objs=json.qpdf[1],protectedFeatures=new Set(inv.protectedFeatures);let flate=0,raw=0,encoded=0,streams=0,visits=0;
 function walk(v,depth=0){if(++visits>500000||depth>64)throw Error('PDF graph limit');if(!v||typeof v!=='object')return;for(const [k,x] of Object.entries(v)){if(extraProtected.has(k)&&x!==null)protectedFeatures.add(k);walk(x,depth+1);}}
 for(const [key,o] of Object.entries(objs)){
  walk(o);const d=o?.stream?.dict;if(!d)continue;const n=d['/Length'];if(!Number.isSafeInteger(n)||n<0)throw Error('Unverified stream length');if(n>limits.inputBytes)throw Error('Stream exceeds limit');if(d['/Type']==='/XRef'||d['/Type']==='/ObjStm')continue;
  const f=Array.isArray(d['/Filter'])?d['/Filter']:[d['/Filter']];streams++;encoded+=n;if(f.includes('/FlateDecode'))flate+=n;else if(!d['/Filter'])raw+=n;
  if(d['/Subtype']==='/Image'){const w=d['/Width'],h=d['/Height'],b=d['/BitsPerComponent']??(d['/ImageMask']?1:null);if(![w,h,b].every(v=>Number.isSafeInteger(v)&&v>0)||w>32768||h>32768||w*h>40_000_000||w*h*b*4/8>80*MiB)throw Error('Image expansion risk');}
 }
 const infoRef=objs.trailer?.value?.['/Info'];const info=infoRef?objs['obj:'+infoRef]?.value:null;
 if(infoRef&&(!info||Object.values(info).some(v=>v!==null&&!['string','number','boolean'].includes(typeof v)||typeof v==='string'&&/^\d+ \d+ R$/.test(v))))protectedFeatures.add('complex-info');
 const pages=json.pages.map(p=>({label:p.label??null,contents:p.contents?.length??0,images:(p.images??[]).map(i=>[i.name,i.width,i.height,i.bitspercomponent,i.colorspace]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))}));
 return {...inv,protectedFeatures:[...protectedFeatures].sort(),stats:{flate,raw,encoded,streams},detail:JSON.stringify(stable({pages,info:info??null}))};
}
export function routes(mode,stats){
 if(!['fast','balanced','maximum'].includes(mode))throw RangeError('Unknown compression mode');
 // Fast skips recompression of existing Flate. Balanced re-encodes at level 6
 // only when Flate dominates; Maximum runs strong first and falls back
 // to fast only when strong is rejected or fails to reduce the file.
 const fast={id:'fast',level:6,recompress:false},balanced={id:'balanced',level:6,recompress:true},strong={id:'maximum',level:9,recompress:true};
 if(mode==='fast')return [fast];if(mode==='balanced')return [stats.flate>=65536&&stats.flate>=stats.encoded*.2?balanced:fast];
 return [strong,fast];
}
export async function verifyAssets({js,wasm}={}){for(const [key,bytes,n] of [['js',js,43376],['wasm',wasm,1334286]]){if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==n)throw Error('Invalid QPDF asset: '+key);const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(digest!==assetPins[key])throw Error('QPDF hash mismatch: '+key);}return {js,wasm};}
export function admit(input,mode){if(!(input instanceof Blob)||input.size<5||input.size>limits.inputBytes)throw RangeError('PDF must be between 5 bytes and 16 MiB');if(!['fast','balanced','maximum'].includes(mode))throw RangeError('Invalid mode');}
export class BudgetError extends Error{}
export async function runDocument({q,input,mode='balanced',mount,signal,clock=()=>performance.now()}){
 admit(input,mode);const start=clock(),phases=[],attempts=[];let peakWasm=0,winner=null,bestBytes=input.size,route='original',before=null,cleanup=null,primary,failed=false;
 const check=()=>signal?.throwIfAborted();
 const heap=()=>{const n=q.HEAPU8?.buffer?.byteLength;if(!Number.isSafeInteger(n)||n<1)throw Error('WASM heap metric unavailable');peakWasm=Math.max(peakWasm,n);if(n>limits.wasmBytes)throw new BudgetError('Observed WASM heap exceeds research limit');};
 const unlink=p=>{const i=p.lastIndexOf('/');if(q.FS.readdir(p.slice(0,i)||'/').includes(p.slice(i+1)))q.FS.unlink(p);};
 function phase(name,args){check();heap();const t=clock();let code;try{code=q.callMain(args)??0;}catch(e){if(!Number.isInteger(e?.status))throw e;code=e.status;}finally{phases.push({name,ms:clock()-t,exitCode:code??null,wasmBytes:q.HEAPU8?.buffer?.byteLength??null});}heap();check();if(code!==0)throw Error(name+' QPDF exit '+code);}
 function inspectFile(path,name){const meta='/cupe-r1/meta.json';try{phase(name,['--json','--json-stream-data=none',path,meta]);const n=q.FS.stat(meta).size;if(n<1||n>limits.inspectionBytes)throw new BudgetError('Inspection exceeds cap');return inspect(JSON.parse(new TextDecoder().decode(q.FS.readFile(meta))));}finally{unlink(meta);}}
 let sourceTransport;
 try{
  check();const head=new Uint8Array(await input.slice(0,5).arrayBuffer());if(new TextDecoder().decode(head)!=='%PDF-')throw Error('Missing PDF header');
  q.FS.mkdir('/cupe-r1');const mounted=await mount(q,input);cleanup=mounted.cleanup;sourceTransport=mounted.transport;const source=mounted.path;check();
  before=inspectFile(source,'source-inspect');phase('source-check',['--check',source]);
  if(!before.protectedFeatures.length){for(const candidate of routes(mode,before.stats)){
    const path='/cupe-r1/'+candidate.id+'.pdf';let kept=false,entry={route:candidate.id,bytes:null,status:'rejected'};attempts.push(entry);
    try{
     phase('compress-'+candidate.id,['--compress-streams=y','--decode-level=generalized',...(candidate.recompress?['--recompress-flate']:[]),'--compression-level='+candidate.level,'--object-streams=generate',source,path]);
     const size=q.FS.stat(path).size;entry.bytes=size;if(size<5||size>=bestBytes){entry.status='not-smaller';continue;}
     phase('check-'+candidate.id,['--check',path]);const after=inspectFile(path,'inspect-'+candidate.id);
     if(!sameInventory(before,after)||before.detail!==after.detail){entry.status='inventory-mismatch';continue;}
     if(winner)unlink(winner);winner=path;bestBytes=size;route=candidate.id;kept=true;entry.status='validated';break;
    }catch(e){check();if(e instanceof BudgetError)throw e;entry.status='candidate-error';entry.error=String(e?.message??e).slice(0,100);break;}
    finally{if(!kept)unlink(path);}
  }}
  check();let bytes=null;if(winner){const b=q.FS.readFile(winner);if(b.byteLength!==bestBytes)throw Error('Candidate changed');bytes=b.byteOffset===0&&b.byteLength===b.buffer.byteLength?b.buffer:b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}
  return {bytes,report:{revision:'pdf-r1',mode,route,sourceTransport,inputBytes:input.size,outputBytes:bestBytes,pageCount:before.pageCount,protectedFeatures:before.protectedFeatures,attempts,phases,peakWasmBytes:peakWasm,elapsedMs:clock()-start,verification:'QPDF check + structural inventory; visual parity not verified at runtime',reason:before.protectedFeatures.length?'protected-original':winner?'smaller-validated-candidate':'no-smaller-validated-candidate'}};
 }catch(e){failed=true;primary=e;throw e;}
 finally{const errors=[];try{if(winner)unlink(winner);}catch(e){errors.push(e);}try{await cleanup?.();}catch(e){errors.push(e);}try{if(q.FS.readdir('/').includes('cupe-r1'))q.FS.rmdir('/cupe-r1');}catch(e){errors.push(e);}if(errors.length)throw new AggregateError(failed?[primary,...errors]:errors,'Document cleanup failed');}
}
export async function mountMemory(q,input){const path='/cupe-r1/source.pdf';q.FS.writeFile(path,new Uint8Array(await input.arrayBuffer()));return {path,transport:'memfs-once',cleanup:()=>q.FS.unlink(path)};}
export async function mountBrowser(q,input){if(input.size<=4*MiB)return mountMemory(q,input);if(!q.WORKERFS)throw Error('WORKERFS unavailable');q.FS.mkdir('/cupe-r1/source');q.FS.mount(q.WORKERFS,{blobs:[{name:'in.pdf',data:input}]},'/cupe-r1/source');return {path:'/cupe-r1/source/in.pdf',transport:'workerfs-once',cleanup(){q.FS.unmount('/cupe-r1/source');q.FS.rmdir('/cupe-r1/source');}};}
