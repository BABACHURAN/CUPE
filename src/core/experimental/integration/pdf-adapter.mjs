import {inspectPdfJson,sameInventory} from './pdf-inspect.js';
import {runArtifactJob} from './artifact-job.mjs';
const MiB=1048576;
export const assetPins=Object.freeze({js:'c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884',wasm:'69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd'});
const assetBase='https://raw.githubusercontent.com/BABACHURAN/chirags-toolbox/5624c662bf3d7289bf19c4ed0b282301d2525ed2/assets/';
export async function verifyAssets({js,wasm}){for(const [name,bytes] of Object.entries({js,wasm})){if(!(bytes instanceof ArrayBuffer)||bytes.byteLength>(name==='js'?256*1024:2*MiB))throw Error('Invalid QPDF asset');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==assetPins[name])throw Error('QPDF asset hash mismatch');}return {js,wasm};}
export async function loadAssets(signal){const pairs=await Promise.all(['js','wasm'].map(async k=>{const r=await fetch(assetBase+'qpdf.'+k,{signal});if(!r.ok)throw Error('QPDF asset download failed');return [k,await r.arrayBuffer()];}));return verifyAssets(Object.fromEntries(pairs));}
// Baseline lossless QPDF route only. No image recompression or lossy conversion.
// Untrusted input still requires a real browser/WASM memory limit; current reservation is an estimate.
// Exported protocol adapter for deterministic test doubles and alternate trusted engines.
// Production entry point always checks the pinned assets before executing.
export async function runPdfProtocol({input,pinned,capacityBytes=128*MiB,workerFactory,sink,signal}){
 if(!(input instanceof Blob)||input.size<5||input.size>16*MiB)throw RangeError('PDF exceeds 16 MiB research limit or is empty');
 const outputBudget=input.size*2,taskBudget=capacityBytes-outputBudget;
 if(!Number.isSafeInteger(taskBudget)||taskBudget<64*MiB+input.size*3)throw RangeError('PDF estimated admission exceeded');
 signal?.throwIfAborted();
 return runArtifactJob({capacity:{memoryBytes:capacityBytes,tempBytes:0,cpuSlots:1,workerSlots:1},taskResources:{memoryBytes:taskBudget,cpuSlots:1,workerSlots:1},outputResources:{memoryBytes:outputBudget},workerFactory,sink,signal,
  async execute(run,s){let first=true;const phases=[];async function phase(phase,input){s.throwIfAborted();const r=await run({phase,input,preferWorkerFs:true,memfsCapBytes:4*MiB,lifecycleMode:'persistent-cached',...(first?pinned:{})},{timeoutMs:90000});first=false;phases.push({phase,elapsedMs:r.metrics?.elapsedMs??null,wasmLinearBytes:r.metrics?.wasmLinearBytes??null});return r.result;}
   const inspect=async b=>{const r=await phase('inspect',b);if(!(r instanceof ArrayBuffer)||r.byteLength>4*MiB)throw Error('Invalid inspection response');return inspectPdfJson(JSON.parse(new TextDecoder().decode(r)));};
   await phase('check',input);const before=await inspect(input);let winner=input,route='original',reason='protected features';
   if(!before.protectedFeatures.length){reason='no smaller validated candidate';try{const bytes=await phase('compress',input);if(!(bytes instanceof ArrayBuffer))throw Error('Invalid PDF candidate');if(bytes.byteLength<input.size){const candidate=new Blob([bytes],{type:'application/pdf'});await phase('check',candidate);const after=await inspect(candidate);if(sameInventory(before,after)){winner=candidate;route='qpdf';reason='smaller structurally validated candidate';}}}catch(e){s.throwIfAborted();reason='candidate rejected: '+String(e?.message??e).slice(0,160);}}
   return {blob:winner,metadata:{route,reason,inputBytes:input.size,outputBytes:winner.size,pageCount:before.pageCount,validation:'QPDF check and inventory; not visual parity',phases}};
  }});
}

export async function runPdf(options){const pinned=await verifyAssets(options.assets);options.signal?.throwIfAborted();return runPdfProtocol({...options,pinned});}
