// CUPE V5.10.7 — Combined General PDF Embedded Image Lab.
// Ships, in one browser lab: QPDF->CUPE as a fourth candidate + best-of-five
// selection (V5.10.1), OPFS staging + single final reconstruction with dynamic
// batch sizing (V5.10.2), general dedup by repointing (V5.10.2), adaptive codec
// gating (V5.10.4), pure-JS JPEG/DCT + Lossless/Balanced/Extreme profiles
// (V5.10.5), ASCII85 EOD fix (V5.10.5, in mono-embedded.js). No new codecs.
// The 48 MiB input cap is NOT raised here: it is resolved by measurement
// (see ../../CAP48_RESOLUTION.md), not by editing this number.
// Profiles: `profile` gates codec attempts (exact/guarded/layered-research);
// `jpegProfile` is the Lossless/Balanced/Extreme profile. Lossless never
// re-encodes JPEG, never resizes, never converts colour to grayscale.
import {eligibleMonoImages} from '../../src/pdf/v5/mono-embedded.js';
import {planExtractionBatches} from '../../src/pdf/v5/extraction-plan.js';
import {dynamicBatchSize,planPatchRounds,estimatePatchBytes} from '../../src/pdf/v5/multipass.js';
import {PatchJsonWriter} from '../../src/pdf/v5/patch-stream.js';
import {hashBlob, hashBlobInWorker, createSha256Tracker} from '../../src/pdf/v5/blob-sha256.js';
import {createWorkerPool} from '../../../src/core/experimental/worker-pool.js';
import {createInspectionCache} from '../../src/pdf/v5/qpdf-lifecycle.js';
import {createStagedBinaryPatch} from '../../src/pdf/v5/staged-binary-patch.js';
import {inventoryAllEligibleImages, planByteBudgetedBatches, processByteBudgetedImages} from '../../src/pdf/v5/byte-budget-planner.js';
import {classifyDocument, planCompressionRoute} from '../../src/pdf/v5/compression-planner.js';
import {eligibleImages,makePatch,sameCustomInventory,sameImageDict} from '../../src/pdf/v5/embedded.js';
import {inspectPdfJson,sameInventory} from '../../src/pdf/v5/inspect.js';
import {createMemoryMonitor} from '../codec-suite-v34/memory.js';
import {samples} from '../pdf/samples.js';
import {createProfiler,routePlan} from '../performance/profile.js';
import {selectImageWork,runBudgetedBatches} from './work-budget.js';
import {createBudget} from '../../src/core/experimental/bounded-runtime.js';
import {createTempStore,opfsBackend} from '../../src/core/experimental/temp-store.js';
import {createCandidateVault} from '../../src/core/experimental/artifact-stream.js';
const $=id=>document.getElementById(id),MiB=1048576,dm=Number(navigator.deviceMemory)||null,baseLimit=(dm&&dm>=4?16:8)*MiB;
const getLimit=()=>dm&&dm>=4&&$('large').checked?48*MiB:baseLimit;
const PATCH_CAP=28*MiB; // V5.10.2 streamed patch cap (was 7 MiB stringified). Bounds one reconstruction.
const assetBase='https://raw.githubusercontent.com/BABACHURAN/chirags-toolbox/5624c662bf3d7289bf19c4ed0b282301d2525ed2/assets/';
const specs=[['qpdf.js','c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884',65536],['qpdf.wasm','69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd',2*MiB]];
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
let assets=null,busy=false,controller=null,output=null,report=null,abortRequestedAt=null;
const sessionRuns=[]; // summaries for the downloadable combined JSON report
const status=s=>$('status').textContent=s;
function sync(){$('route').disabled=busy;if($('plannerMode'))$('plannerMode').disabled=busy;$('retention').disabled=busy;$('profile').disabled=busy;$('jpegProfile').disabled=busy;$('allowGrayscale').disabled=busy;$('large').disabled=busy||!dm||dm<4;$('setup').disabled=busy||!!assets;$('run').disabled=busy||!assets||!$('file').files.length;$('stability').disabled=busy||!assets||!$('file').files.length;$('file').disabled=busy;$('cancel').disabled=!busy;$('pdf').disabled=busy||!output;$('report').disabled=busy||!report;$('combined').disabled=busy||!sessionRuns.length;}
function findXObjectRefs(docJson,ref){
 const out=[];
 const walk=(v)=>{if(Array.isArray(v)){for(const x of v)walk(x);}else if(v&&typeof v==='object'){if(v['/XObject']&&typeof v['/XObject']==='object'){for(const [name,r] of Object.entries(v['/XObject']))if(r===ref)out.push({name});}for(const x of Object.values(v))walk(x);}};
 for(const [id,obj] of Object.entries(docJson?.qpdf?.[1]??{})){const before=out.length;walk(obj);for(let i=before;i<out.length;i++)out[i].objectId=id;}
 return out;
}
function save(b,n){const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
$('device').textContent='Device-memory hint: '+(dm??'unknown')+' GiB · input cap '+baseLimit/MiB+' MiB (optional large research test: 48 MiB on >=4 GiB hint) · source file and engine stay on device during processing.';
for(const s of samples){const li=document.createElement('li'),a=document.createElement('a');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=s.name;li.append(a,document.createTextNode(' — '+s.size+' · '+s.kind));$('samples').append(li);}
// ---- OPFS staging (V5.10.2): intermediates live on disk, not in RAM. ----
// One directory per run; removed on settle (success, cancel, failure).
// If OPFS is unavailable the lab falls back to in-memory blobs and records it.
let stagingRoot=null;
async function stagingDir(runId){
 if(!navigator.storage?.getDirectory)return null;
 try{
  stagingRoot??=await navigator.storage.getDirectory();
  return await stagingRoot.getDirectoryHandle('cupe-c19-9-2-staging',{create:true})
   .then(d=>d.getDirectoryHandle(runId,{create:true}));
 }catch(e){return null;}
}
async function stageBlob(dir,name,blob){
 if(!dir)return {mode:'memory-fallback',name,bytes:blob.size};
 const h=await dir.getFileHandle(name,{create:true});
 const w=await h.createWritable();await w.write(blob);await w.close();
 return {mode:'opfs',name,bytes:blob.size};
}
async function readStaged(dir,name){
 const h=await dir.getFileHandle(name);return await h.getFile();
}
async function listStaged(dir){
 if(!dir)return [];
 const out=[];for await(const [name,h] of dir.entries()){if(h.kind==='file')out.push({name,bytes:(await h.getFile()).size});}
 return out;
}
async function cleanupStaging(runId){
 if(!stagingRoot)return {removed:false,leftovers:null};
 try{
  const top=await stagingRoot.getDirectoryHandle('cupe-c19-9-2-staging');
  await top.removeEntry(runId,{recursive:true});
  let left;try{left=await listStaged(await top.getDirectoryHandle(runId));return {removed:false,leftovers:left,error:'run directory still exists'};}catch(e){if(e.name!=='NotFoundError')throw e;}return {removed:true,leftovers:[]};
 }catch(e){return {removed:false,leftovers:null,error:String(e?.message??e).slice(0,120)};}
}
async function loadAssets(signal){
 const loaded=[];
 for(const [name,expected,max] of specs){signal.throwIfAborted();const r=await fetch(assetBase+name,{signal,credentials:'omit',referrerPolicy:'no-referrer'});if(!r.ok)throw Error('Pinned engine download failed: '+name);const b=await r.arrayBuffer();if(b.byteLength>max||await hash(b)!==expected)throw Error('engine-hash-'+name);loaded.push(b);}
 return loaded;
}
function worker(phase,input,signal,extra={}){
 return new Promise(async(resolve,reject)=>{let w,timer,done=false;function finish(e,r){if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',abort);w?.terminate();e?reject(e):resolve(r);}const abort=()=>finish(signal.reason??Error('cancelled'));
 try{signal.throwIfAborted();signal.addEventListener('abort',abort,{once:true});if(!(input instanceof Blob))throw Error('expected-source-blob');signal.throwIfAborted();w=new Worker('../pdf/worker.js');timer=setTimeout(()=>finish(Error('worker-deadline')),90000);w.onmessage=({data:r})=>r?.ok?finish(null,r):finish(Error(r?.error??'worker-error'));w.onerror=()=>finish(Error('worker-crashed'));w.postMessage({phase,input,js:assets[0],wasm:assets[1],fastCapBytes:baseLimit,...extra});}catch(e){finish(e);}});
}
$('setup').onclick=async()=>{busy=true;controller=new AbortController();sync();try{status('Verifying pinned engine files…');assets=await loadAssets(controller.signal);status('Engine ready. Select a PDF.');}catch(e){status(String(e.message??e));}finally{busy=false;controller=null;sync();}};
$('file').onchange=()=>{output=null;report=null;sync();};

// ---- Streamed patch (V5.10.2): PatchJsonWriter writes the patch JSON
// incrementally to an OPFS file, so peak memory is bounded by one image's
// base64, not by the whole patch. The worker reads the file back from OPFS
// (phase 'patch-opfs'); if worker-side OPFS is unavailable it falls back to
// the string patch, capped at the same 28 MiB. The patch JSON produced here
// is semantically identical to JSON.stringify(makePatch(header, objects)):
// stream entries carry {stream:{dict,data}}, repoint entries carry the full
// QPDF-JSON object value ({"value":...} or {"stream":...}).
async function writePatchFile(dir,runId,tag,header,objects,repoints){
 const name=`patch-${tag}.json`;
 const h=await dir.getFileHandle(name,{create:true});
 const writable=await h.createWritable();
 const sink={write:c=>writable.write(c)};
 const w=new PatchJsonWriter(sink);
 await w.start({jsonversion:2,pdfversion:header.pdfversion});
 for(const [id,obj] of Object.entries(objects)){
  if(obj?.stream)await w.writeStreamEntry(id,obj.stream.dict,obj.stream.data);
  else await w.writeValueEntry(id,obj?.value??obj);
 }
 for(const [id,full] of Object.entries(repoints)){
  if(full?.stream)await w.writeStreamEntry(id,full.stream.dict,full.stream.data);
  else await w.writeValueEntry(id,full?.value??full);
 }
 const done=await w.end();await writable.close();
 return {name,bytes:done.bytes,entries:done.entries};
}
async function runPatch(run,sourceBlob,header,objects,repoints,signal,dir,runId,tag){
 const total=Object.entries(objects).reduce((n,[,o])=>n+(o?.stream?.data?.length??JSON.stringify(o).length),0)
  +Object.entries(repoints).reduce((n,[,o])=>n+JSON.stringify(o).length,0);
 if(total>PATCH_CAP)throw Error('patch-budget:'+total);
 if(dir){
  try{
   const f=await writePatchFile(dir,runId,tag,header,objects,repoints);
   const r=await run('patch-opfs',sourceBlob,'Write CUPE candidate ('+tag+', streamed patch)',{runId,patchName:f.name});
   return {result:r,method:'streamed-opfs',patchBytes:f.bytes,patchEntries:f.entries};
  }catch(e){
   signal.throwIfAborted();
   if(!String(e?.message??e).includes('patch-opfs-unavailable'))throw e;
   // Fall through to the string patch below.
  }
 }
 const patch=JSON.stringify(makePatch(header,{...objects,...repoints}));
 if(patch.length>PATCH_CAP)throw Error('patch-budget:'+patch.length);
 const r=await run('patch',sourceBlob,'Write CUPE candidate ('+tag+', string patch fallback)',{patch});
 return {result:r,method:'string-fallback',patchBytes:patch.length,patchEntries:Object.keys(objects).length+Object.keys(repoints).length};
}
// ---- CUPE pass over one source file (V5.10.1 + V5.10.2 + V5.10.4 + V5.10.5).
// `sourceJson`/`sourceInv` describe the CURRENT working file: QPDF renumbers
// objects on every rewrite, so pass B (QPDF->CUPE) re-inspects IDs and never
// reuses pass A's object ids. Returns {candidate, combined, custom}.
// `computeCombined` is true for pass A (CUPE->QPDF) and false for pass B:
// QPDF->CUPE->QPDF is an untested order, not a shipped candidate.
async function buildCupe(ctx,sourceFile,sourceJson,sourceInv,tag,computeCombined){
 const {run,inspect,inspectRaw,encode,signal,monitor,report,dir,runId}=ctx;
 const custom={decisions:[],tag};
 const selection=eligibleImages(sourceJson,{guarded:true}),monos=eligibleMonoImages(sourceJson);
 selection.images=[...monos,...selection.images].slice(0,8);selection.totalMonoEligible=monos.length;selection.totalEligible+=monos.length;selection.deferred=Math.max(0,selection.totalEligible-selection.images.length);
 custom.selection={...selection,images:undefined};
 // V5.10.2 dynamic batch sizing, clamped into planExtractionBatches' bounds.
 const avgDecoded=selection.images.length?selection.images.reduce((n,s)=>n+(s.bits===1?Math.ceil(s.w/8)*s.h:s.w*s.h*s.c),0)/selection.images.length:0;
 const heapLimit=performance.memory?.jsHeapSizeLimit??null;
 const availableBytes=heapLimit??(dm?dm*1073741824:512*MiB);
 const dyn=avgDecoded?dynamicBatchSize({availableBytes,avgDecodedBytes:avgDecoded}):1;
 const batchMaxImages=Math.max(1,Math.min(4,dyn));
 const batchMaxDecoded=Math.max(1*MiB,Math.min(8*MiB,Math.max(avgDecoded,1)*batchMaxImages));
 custom.extractionPlan={dynamicBatchSize:dyn,availableBytes,batchMaxImages,batchMaxDecodedBytes:batchMaxDecoded,heapLimitBytes:heapLimit};
 custom.limits={maxImages:8,maxDecodedImageBytes:8*MiB,maxPatchBytes:PATCH_CAP};
 const objects={};let patchBytes=0,header=null;
 const seenStreams=new Map(),repoints={},dedupRemoved=[],resized=[];
 const media=sourceInv.pages?.[0]?.media??null;
 const invOk=inv=>{
  if(!dedupRemoved.length&&!resized.length)return sameCustomInventory(sourceInv,inv);
  if(inv.imageCount!==sourceInv.imageCount-dedupRemoved.length)return false;
  const g=[...sourceInv.imageGeometry];for(const r of dedupRemoved){const i=g.indexOf(r);if(i<0)return false;g.splice(i,1);}
  for(const rz of resized){const i=g.indexOf(rz.from);if(i<0)return false;g[i]=rz.to;}
  return !sourceInv.protectedFeatures.length&&!inv.protectedFeatures.length&&sourceInv.pageCount===inv.pageCount&&sourceInv.outlineCount===inv.outlineCount&&JSON.stringify(sourceInv.pages)===JSON.stringify(inv.pages)&&JSON.stringify(g.sort())===JSON.stringify(inv.imageGeometry);
 };
 const batches=planExtractionBatches(selection.images,{maxImages:batchMaxImages,maxDecodedBytes:batchMaxDecoded});
 custom.extraction={plannedBatches:batches.map(b=>b.map(x=>x.id)),plannedRounds:planPatchRounds(selection.images.map(s=>({encodedBytes:s.encodedBytes??s.decodedBytes??0})),{maxImagesPerRound:8,maxPatchBytesPerRound:PATCH_CAP}).length,calls:0,fallbacks:0};
 const extract=async ids=>{custom.extraction.calls++;return JSON.parse(new TextDecoder().decode((await run('extract',sourceFile,'Extract '+ids.length+' image(s) ['+tag+']',{objectIds:ids})).result));};
 for(const batch of batches){
  signal.throwIfAborted();let bundle=null;
  try{bundle=await extract(batch.map(x=>x.id));}catch(e){signal.throwIfAborted();custom.extraction.fallbacks++;}
  for(const spec of batch){signal.throwIfAborted();try{
   const data=bundle?.qpdf?.[1]?.[spec.id];
   const extracted=data?{qpdf:[bundle.qpdf[0],{[spec.id]:data}]}:await extract([spec.id]);
   if(data)delete bundle.qpdf[1][spec.id];
   if(!header)header=extracted.qpdf[0];
   const streamB64=extracted.qpdf[1][spec.id]?.stream?.data;
   const kept=streamB64?seenStreams.get(streamB64):null;
   if(kept&&sameImageDict(kept.dict,spec.dict)){
    const refs=findXObjectRefs(sourceJson,spec.id.slice(4));
    let repointed=0;
    for(const {objectId,name} of refs){
     const full=JSON.parse(JSON.stringify(sourceJson.qpdf[1][objectId]));
     const dict=full.value??full;
     const xo=dict['/Resources']?.['/XObject']??dict['/XObject'];
     if(!xo||xo[name]!==spec.id.slice(4))continue;
     xo[name]=kept.id.slice(4);repoints[objectId]=full;repointed++;
    }
    if(repointed){
     dedupRemoved.push(JSON.stringify([spec.w,spec.h,spec.bits??8]));
     custom.decisions.push({id:spec.id,selected:'dedup-repoint',sourceBytes:extracted.qpdf[1][spec.id]?.stream?.data?.length??null,keptId:kept.id,repointed});
     continue;
    }
   }
   if(streamB64&&!seenStreams.has(streamB64))seenStreams.set(streamB64,{id:spec.id,dict:spec.dict});
   monitor.mark('CUPE image '+spec.id+' ['+tag+']');status('CUPE image '+spec.id+' ['+tag+']');const r=await encode(spec,extracted,media,tag);
   if(!r.ok){custom.decisions.push({id:spec.id,selected:'original',reason:r.error});continue;}
   if(r.object){
    const cost=JSON.stringify(r.object).length;if(patchBytes+cost>PATCH_CAP){custom.decisions.push({id:spec.id,selected:'original',reason:'patch-budget'});continue;}objects[spec.id]=r.object;patchBytes+=cost;header=r.header;
   }
   custom.decisions.push(r.decision);
   if(r.decision.resized&&r.decision.resize)resized.push({from:JSON.stringify([spec.w,spec.h,spec.bits??8]),to:JSON.stringify([r.decision.resize.to[0],r.decision.resize.to[1],spec.bits??8])});
  }catch(e){signal.throwIfAborted();custom.decisions.push({id:spec.id,selected:'original',reason:String(e.message??e).slice(0,120)});}
  }
  bundle=null;
 }
 custom.dedup={repointed:Object.keys(repoints).length,removedGeometries:dedupRemoved,resizedGeometries:resized};
 const out={custom,candidate:null,combined:null,invOk};
 if(header&&(Object.keys(objects).length||Object.keys(repoints).length)){try{
   const pr=await runPatch(run,sourceFile,header,objects,repoints,signal,dir,runId,tag);
   custom.patch={method:pr.method,patchBytes:pr.patchBytes,patchEntries:pr.patchEntries,capBytes:PATCH_CAP};
   const customBlob=new Blob([pr.result.result],{type:'application/pdf'});
   custom.candidateBytes=customBlob.size;out.candidate=customBlob;
   if(computeCombined){
    let combined=null;
    try{
     const inv=await inspect(customBlob,'Inspect patched intermediate ['+tag+']');
     if(!invOk(inv))throw Error('patched-inventory-mismatch');
     await run('check',customBlob,'Check patched intermediate ['+tag+']');
     const rr=await run('compress',customBlob,'QPDF after CUPE patch ['+tag+']');
     const cb=new Blob([rr.result],{type:'application/pdf'});
     const ci=await inspect(cb,'Inspect combined candidate ['+tag+']');
     if(!invOk(ci))throw Error('combined-inventory-mismatch');
     await run('check',cb,'Check combined structure ['+tag+']');
     combined=cb;custom.combinedBytes=cb.size;
    }catch(e){signal.throwIfAborted();custom.combinedError=String(e.message??e).slice(0,120);
     // The worker's compress-phase result bound rejects an output larger
     // than its input; the error carries the output size, so record it:
     // a combined candidate larger than the CUPE candidate is correctly
     // not selected, and its size is evidence, not a missing value.
     const m=/^result-budget:(\d+)$/.exec(String(e.message??e));if(m)custom.combinedBytesAttempted=Number(m[1]);}
    out.combined=combined;
   }else custom.combinedSkipped='qpdf-then-cupe-then-qpdf is an untested order';
  }catch(e){signal.throwIfAborted();custom.reason=String(e.message??e).slice(0,120);}
 }else custom.reason='no-image-replacement';
 return out;
}

// ---- One full V5.10.7 run: baseline + pass A (CUPE, CUPE->QPDF) + pass B
// (QPDF->CUPE) + best-of-five selection. `opts.signal` lets the stability
// loop share one AbortController across 50 runs; otherwise runOnce owns it.
async function runOnce(file,opts={}){
 const runId='run-'+Date.now()+'-'+Math.floor(Math.random()*1e6);
 const ownController=!opts.signal;
 if(ownController){busy=true;controller=new AbortController();}
 const signal=opts.signal??controller.signal;
 const start=performance.now(),monitor=createMemoryMonitor($('memory'));monitor.start();
 const route=$('route').value,plan=routePlan(route),profiler=createProfiler(),sequential=$('retention').value==='sequential';
 sync();$('profileBreakdown').textContent='Running…';
 const dir=await profiler.measure('Staging setup',()=>stagingDir(runId));
 let vault=null,vaultBudget=null,vaultStore=null;
 const deadline=ownController?setTimeout(()=>controller?.abort(new DOMException('Research job deadline','AbortError')),300000):null;
 sync();
 const shaTracker=createSha256Tracker();
 let qpdfPool=null,imgPool=null;
 const inspCache=createInspectionCache(2);
 if(plan.integrated){
  qpdfPool=createWorkerPool({size:1,reuse:true,factory:()=>new Worker('../pdf/qpdf-worker.js')});
  imgPool=createWorkerPool({size:2,reuse:true,factory:()=>new Worker('../pdf/image-worker.js',{type:'module'})});
 }
 report={revision:plan.integrated?'cupe-c19-9-2-preview':'cupe-c19-9-2-reference',route,plannerMode:$('plannerMode')?.value??'balanced',retention:sequential?'c18-opfs-experimental':'muse-browser-baseline',runId,sourceTransport:plan.integrated?'adaptive-memfs-workerfs-binary':'hybrid-size-admission',hashStrategy:plan.integrated?'adaptive-worker':'js-reference',largeOptIn:$('large').checked,inputCapBytes:getLimit(),profile:$('profile').value,jpegProfile:$('jpegProfile').value,allowGrayscale:$('jpegProfile').value==='extreme'&&$('allowGrayscale').checked,device:{deviceMemoryGiB:dm,logicalCores:navigator.hardwareConcurrency??null},source:{bytes:file.size,sha256:null},stages:[],candidates:[{name:'original',bytes:file.size,validated:true}],cupePasses:{},staging:{mode:dir?'opfs':'memory-fallback',staged:[],leftovers:null},status:'running',selected:'original',outputBytes:file.size,quality:'independent-render-not-run'};
 const run=async(phase,b,label,extra={})=>{
  monitor.mark(label);status(label);const at=performance.now();
  const {timeoutMs=90000,...request}=extra;
  const r=await profiler.measure('QPDF '+phase,()=>plan.integrated
   ?qpdfPool.run({phase,input:b,js:assets[0],wasm:assets[1],sourceId:request.sourceId??null,preferWorkerFs:true,memfsCapBytes:baseLimit,...request},{signal,timeoutMs})
   :worker(phase,b,signal,extra));
  report.stages.push({phase:label,...r.metrics,hostWallMs:performance.now()-at});return r;
 };
 const inspectRaw=async(b,label,cacheKey=null)=>{
  if(cacheKey){const hit=inspCache.get(cacheKey);if(hit)return hit;}
  const parsed=JSON.parse(new TextDecoder().decode((await run('inspect',b,label,{sourceId:cacheKey})).result));
  if(cacheKey)inspCache.set(cacheKey,parsed);
  return parsed;
 };
 const inspect=async(b,label,cacheKey=null)=>inspectPdfJson(await inspectRaw(b,label,cacheKey),{large:b.size>16*MiB});
 const encode=(spec,extracted,media,binaryStream=null,header=null,timeoutMs=45000)=>profiler.measure('Image codec + worker',()=>plan.integrated
  ?imgPool.run({spec,binaryStream,header,profile:report.profile,jpegProfile:report.jpegProfile,allowGrayscale:report.allowGrayscale,returnBinary:true},{signal,timeoutMs,transfer:binaryStream?[binaryStream.bytes]:[]})
  :new Promise((resolve,reject)=>{let w,t,at,done=false;const finish=(e,r)=>{if(done)return;done=true;clearTimeout(t);if(at)clearTimeout(at);signal.removeEventListener('abort',abort);w?.terminate();e?reject(e):resolve(r);};const abort=()=>{try{w?.postMessage({type:'abort'});}catch{} if(!done)at=setTimeout(()=>finish(signal.reason??Error('cancelled')),250);};try{signal.throwIfAborted();w=new Worker('../pdf/image-worker.js',{type:'module'});signal.addEventListener('abort',abort,{once:true});t=setTimeout(()=>finish(Error('image-deadline')),45000);w.onmessage=({data:r})=>r?.aborted?finish(signal.reason??Error('cancelled')):finish(null,r);w.onerror=()=>finish(Error('image-worker-error'));w.postMessage({spec,extracted,profile:report.profile,jpegProfile:report.jpegProfile,allowGrayscale:report.allowGrayscale,mediaW:media?media[2]-media[0]:null,mediaH:media?media[3]-media[1]:null});}catch(e){finish(e);}}));
 const measuredStage=(...args)=>profiler.measure('OPFS candidate write',()=>stageBlob(...args));
 const ctx={run,inspect,inspectRaw,encode,signal,monitor,report,dir,runId};
 const validate=async(blob,label,okFn,cacheKey=null)=>{
  try{const inv=await inspect(blob,'Inspect '+label,cacheKey);if(!okFn(inv))return {ok:false,reason:'inventory-mismatch',inventory:inv};await run('check',blob,'Check '+label,{sourceId:cacheKey});return {ok:true,inventory:inv};}
  catch(e){signal.throwIfAborted();return {ok:false,reason:String(e.message??e).slice(0,120)};}
 };
 const shaOf=async b=>profiler.measure('SHA-256',async()=>{
  if(plan.integrated){const r=await hashBlobInWorker(b,{signal,strategy:'adaptive',budgetAvailableBytes:8*MiB});shaTracker.record(r);return r.digest;}
  return hashBlob(b,{signal,strategy:'js-reference'});
 });
 const offer=async(name,blob)=>{
   if(!vault||blob.size>=file.size)return;
   const expected=await shaOf(blob);const source=(async function*(){for(let i=0;i<blob.size;i+=256*1024){signal.throwIfAborted();yield new Uint8Array(await blob.slice(i,i+256*1024).arrayBuffer());}})();
   const chosen=await profiler.measure('OPFS candidate vault',()=>vault.offer(source,{label:name,signal,verify:async({size,read})=>{if(size!==blob.size)return false;let at=0,ok=true;await read(async c=>{const ref=new Uint8Array(await blob.slice(at,at+c.length).arrayBuffer());for(let i=0;i<c.length;i++)if(c[i]!==ref[i]){ok=false;break;}at+=c.length;});return ok&&at===size;}}));
   report.vault.offers.push({name,bytes:blob.size,sha256:expected,selected:chosen});
 };

 try{
  if(file.size>getLimit())throw Error('Input exceeds current research cap');
  if(sequential){if(!dir)throw Error('OPFS required for experimental retention; choose baseline if unavailable');vaultBudget=createBudget(512*1024);const backend=await opfsBackend({root:dir});vaultStore=createTempStore({budget:vaultBudget,backend,chunkBytes:256*1024,maxBytes:2*file.size,maxFiles:2});vault=createCandidateVault({store:vaultStore});report.vault={offers:[],storage:null,cleanup:null};}
  const header=new TextDecoder().decode(await file.slice(0,8).arrayBuffer());if(!header.startsWith('%PDF-'))throw Error('not-pdf');
  report.source.sha256=await shaOf(file);signal.throwIfAborted();
  const originalJson=await inspectRaw(file,'Inspect original',report.source.sha256);report.source.encrypted=originalJson.encrypt?.encrypted??null;
  if(report.source.encrypted===true){output=file;report.outputSha256=report.source.sha256;report.reason='encrypted-original-retained';report.status='complete';status('Encrypted document: original retained.');return report;}
  const a=inspectPdfJson(originalJson,{large:file.size>16*MiB});report.source.inventory=a;
  if(plan.integrated){
   const cls=classifyDocument(originalJson,a,{sourceBytes:file.size});
   const pRoute=planCompressionRoute(cls,{mode:report.plannerMode,jpegProfile:report.jpegProfile,allowGrayscale:report.allowGrayscale});
   report.classification=cls;report.plannerRoute={...pRoute,requestedSecondPass:pRoute.runSecondPass,runSecondPass:false,codecProfile:report.profile,route:pRoute.runImagePass?'cupe-single-binary':pRoute.route,allowDownsample:false};
   if(report.profile==='layered'&&report.jpegProfile==='lossless')throw Error('layered-profile-requires-explicit-lossy-mode');
  }
  if(a.protectedFeatures.length){output=file;report.outputSha256=report.source.sha256;report.reason='protected-or-complex-features';}
  else if(plan.integrated){
   await run('check',file,'Check original structure',{sourceId:report.source.sha256});
   const pRoute=report.plannerRoute;
   let qpdfRef=null;
   if(pRoute.runQpdfCompress){
    try{
     const r=await run('compress',file,'Recompress PDF streams (QPDF baseline)',{sourceId:report.source.sha256});
     const candidate=new Blob([r.result],{type:'application/pdf'});
     const v=await validate(candidate,'QPDF reference candidate',inv=>sameInventory(a,inv),'qpdf-ref-'+runId);
     if(v.ok&&candidate.size<file.size){qpdfRef=candidate;report.candidates.push({name:'qpdf-reference-candidate',bytes:candidate.size,validated:true});if(vault){await offer('qpdf-reference-candidate',candidate);qpdfRef=null;}}
    }catch(e){signal.throwIfAborted();report.referenceError=String(e.message??e).slice(0,120);}
   }
   let cupeBlob=null;
   if(pRoute.runImagePass&&!dir){report.cupePasses.original={skipped:'opfs-required-for-binary-patches'};}
   if(pRoute.runImagePass&&dir){
    const invAll=inventoryAllEligibleImages(originalJson,{guarded:report.jpegProfile!=='lossless',maxSingleDecodedBytes:4*MiB});
    const work=selectImageWork(invAll.admitted,{mode:report.plannerMode,lossless:report.jpegProfile==='lossless',validatedReference:report.candidates.some(c=>c.name==='qpdf-reference-candidate'&&c.validated)});
    const batches=planByteBudgetedBatches(work.images,{batchDecodedBudget:4*MiB,maxBatchImages:8,maxSingleDecodedBytes:4*MiB});
    const patchDir=await dir.getDirectoryHandle('binary-streams',{create:true});
    const staged=createStagedBinaryPatch(patchDir,{maxBytes:Math.min(file.size,28*MiB)});let patchHeader=null;
    // Dedup/repoint and downsampling are held until independent preservation tests pass.
    report.cupePasses.original={tag:'c19-9-2-time-budgeted',workPolicy:{policy:work.policy,limits:work.limits,selected:work.images.length,excluded:work.excluded},inventory:{totalFound:invAll.totalFound,totalAdmitted:invAll.totalAdmitted,totalSkipped:invAll.totalSkipped,skipped:invAll.skipped,dictionarySkippedCounts:invAll.dictionarySkippedCounts},batches:batches.length,processed:0,accepted:0};
    const detail=report.cupePasses.original;
    try{
     const proc=await runBudgetedBatches({batches,limits:work.limits,signal,onProgress:p=>{detail.processed=p.processedCount;detail.accepted=p.acceptedCount;detail.liveBudget=p.remainingMs;},runBatch:async(batch,remaining)=>processByteBudgetedImages({
      batches:[batch],maxConcurrentWorkers:2,signal,
      extractBatch:async(ids)=>{const ex=await run('extract-binary',file,'Extract binary batch ('+ids.length+')',{objectIds:ids,sourceId:report.source.sha256,timeoutMs:Math.max(1,remaining())});if(!patchHeader&&ex.result?.header)patchHeader=ex.result.header;return ex.result;},
      encodeImage:async(spec,bundle)=>{const stream=bundle?.streams?.[spec.id];if(!stream)return {ok:false,error:'missing-extracted-stream'};delete bundle.streams[spec.id];if(remaining()<1)return {ok:false,error:'image-work-budget'};const enc=await encode(spec,null,null,stream,patchHeader,Math.max(1,remaining()));if(!enc?.ok)return {ok:false,error:enc?.error??'encode-rejected'};if(enc.binary)return {ok:true,dict:enc.binary.dict,bytes:new Uint8Array(enc.binary.bytes),decision:enc.decision};return {ok:true,decision:enc.decision};},
      persistStream:async(id,dict,bytes)=>profiler.measure('OPFS binary stream write',()=>staged.persist(id,dict,bytes)),
     })});
     Object.assign(detail,{processed:proc.processedCount,accepted:proc.acceptedCount,peakBatchDecodedBytes:proc.peakBatchDecodedBytes,decisions:proc.decisions,runtimeSkipped:proc.runtimeSkipped,staged:staged.stats(),workResult:{stopReason:proc.stopReason,batchesCompleted:proc.batchesCompleted,batchesTotal:proc.batchesTotal,elapsedImageMs:proc.elapsedImageMs,streamBytesSaved:proc.streamBytesSaved,sourceBytesSampled:proc.sourceBytesSampled,batchError:proc.batchError??null}});
     if(patchHeader&&staged.stats().files){
      const bp=await staged.build(patchHeader);
      const pr=await run('patch-binary',file,'Write CUPE candidate (OPFS binary datafile)',{sourceId:report.source.sha256,patchJson:bp.patchJson,datafileBlobs:bp.datafileBlobs});
      const cb=new Blob([pr.result],{type:'application/pdf'});
      const v=await validate(cb,'CUPE binary candidate',inv=>sameCustomInventory(a,inv),'cupe-bin-'+runId);
      if(v.ok&&cb.size<file.size){cupeBlob=cb;report.candidates.push({name:'cupe-embedded-candidate',bytes:cb.size,validated:true});if(vault){await offer('cupe-embedded-candidate',cb);cupeBlob=null;}}else detail.validation=v.reason??'not-smaller';
     }
    }catch(e){signal.throwIfAborted();detail.error=String(e.message??e).slice(0,180);detail.staged=staged.stats();}
   }
   const best=[...report.candidates].sort((x,y)=>x.bytes-y.bytes)[0];
   if(vault&&best.name!=='original'){const meta=vault.best();if(meta?.label!==best.name||meta.size!==best.bytes)throw Error('vault-selection-mismatch');const parts=[];await profiler.measure('OPFS winner read',()=>vault.read(c=>parts.push(c),{signal}));output=new Blob(parts,{type:'application/pdf'});if(output.size!==best.bytes)throw Error('vault-size-mismatch');}
   else output=best.name==='original'?file:best.name==='qpdf-reference-candidate'?qpdfRef:cupeBlob;
   report.selected=best.name;report.outputBytes=best.bytes;report.outputSha256=await shaOf(output);
   if(vault&&best.name!=='original'&&report.vault.offers.find(x=>x.name===best.name)?.sha256!==report.outputSha256)throw Error('vault-output-hash-mismatch');
   report.reason=best.name==='original'?'original-retained':'smaller-structural-candidate';
  }
  else{
   await run('check',file,'Check original structure');
   let qpdfRef=null,qpdfRefJson=null,qpdfRefInv=null;
   try{
    const r=await run('compress',file,'Recompress PDF streams (QPDF reference baseline)');
    const candidate=new Blob([r.result],{type:'application/pdf'});
    const v=await validate(candidate,'QPDF reference candidate',inv=>sameInventory(a,inv));
    if(!v.ok)report.referenceError=v.reason;
    else if(candidate.size<file.size){
     qpdfRef=candidate;if(plan.secondPass){qpdfRefJson=await inspectRaw(candidate,'Inspect QPDF reference');qpdfRefInv=inspectPdfJson(qpdfRefJson,{large:candidate.size>16*MiB});}else qpdfRefInv=v.inventory;
     report.candidates.push({name:'qpdf-reference-candidate',bytes:candidate.size,validated:true});
     if(vault)await offer('qpdf-reference-candidate',candidate);else if(dir)report.staging.staged.push(await measuredStage(dir,'qpdf-reference.pdf',candidate));
    }else report.reference={selected:'original',outputBytes:file.size,reason:'not-smaller'};
   }catch(e){signal.throwIfAborted();report.referenceError=String(e.message??e).slice(0,120);}
   // Pass A: CUPE on the original (CUPE candidate + CUPE->QPDF combined).
   let passA=plan.firstPass?await buildCupe(ctx,file,originalJson,a,'original',true):{custom:{skipped:'QPDF-only diagnostic'},candidate:null,combined:null};
   report.cupePasses.original=passA.custom;
   for(const [name,blob] of [['cupe-embedded-candidate',passA.candidate],['cupe-then-qpdf-candidate',passA.combined]]){
    if(!blob)continue;
    const v=plan.reuseCombinedValidation&&name==='cupe-then-qpdf-candidate'?{ok:true}:await validate(blob,'CUPE candidate '+name,passA.invOk);
    if(!v.ok){report.cupePasses.original[name+'Validation']=v.reason;continue;}
    report.candidates.push({name,bytes:blob.size,validated:true});
    if(vault)await offer(name,blob);else if(dir)report.staging.staged.push(await measuredStage(dir,name+'.pdf',blob));
   }
   if(vault){passA.candidate=null;passA.combined=null;passA=null;}
   // Pass B: QPDF->CUPE (V5.10.1 fourth candidate) on the reference file.
   let qpdfThenCupe=null;
   if(qpdfRef&&plan.secondPass){
    const passB=await buildCupe(ctx,qpdfRef,qpdfRefJson,qpdfRefInv,'qpdf-reference',false);
    report.cupePasses.qpdfReference=passB.custom;
    if(passB.candidate){
     const v=await validate(passB.candidate,'QPDF->CUPE candidate',passB.invOk);
     if(v.ok){qpdfThenCupe=passB.candidate;report.candidates.push({name:'qpdf-then-cupe-candidate',bytes:passB.candidate.size,validated:true});
      if(vault){await offer('qpdf-then-cupe-candidate',passB.candidate);qpdfThenCupe=null;passB.candidate=null;}else if(dir)report.staging.staged.push(await measuredStage(dir,'qpdf-then-cupe.pdf',passB.candidate));}
     else report.cupePasses.qpdfReference.validation=v.reason;
    }
   }else report.cupePasses.qpdfReference={skipped:plan.secondPass?'no-qpdf-reference-candidate':'route excludes second CUPE pass'};
   // Best-of-five: smallest validated candidate; ties keep the earlier
   // (simpler) candidate: original, qpdf-reference, cupe, cupe->qpdf,
   // qpdf->cupe. Every non-original candidate was inventory-checked and
   // qpdf --check'ed above; the original was --check'ed too.
   const order=['original','qpdf-reference-candidate','cupe-embedded-candidate','cupe-then-qpdf-candidate','qpdf-then-cupe-candidate'];
   const best=[...report.candidates].sort((x,y)=>x.bytes-y.bytes||order.indexOf(x.name)-order.indexOf(y.name))[0];
   let winBlob;if(vault){qpdfRef=null;qpdfRefJson=null;qpdfRefInv=null;if(best.name==='original')winBlob=file;else{const meta=vault.best();if(meta?.label!==best.name||meta.size!==best.bytes)throw Error('vault-selection-mismatch');const parts=[];await profiler.measure('OPFS winner read',()=>vault.read(c=>parts.push(c),{signal}));winBlob=new Blob(parts,{type:'application/pdf'});if(winBlob.size!==best.bytes)throw Error('vault-size-mismatch');}}else winBlob=best.name==='original'?file:best.name==='qpdf-reference-candidate'?qpdfRef:best.name==='cupe-embedded-candidate'?passA.candidate:best.name==='cupe-then-qpdf-candidate'?passA.combined:qpdfThenCupe;
   output=winBlob;report.selected=best.name;report.outputBytes=best.bytes;
   report.outputSha256=await shaOf(winBlob);if(vault&&best.name!=='original'&&report.vault.offers.find(x=>x.name===best.name)?.sha256!==report.outputSha256)throw Error('vault-output-hash-mismatch');
   report.reason=best.name==='original'?(report.reason??'original-retained'):'smaller-structural-candidate';
   if(dir&&!vault){const stagedOut=await measuredStage(dir,'output.pdf',output);report.staging.staged.push(stagedOut);
    const back=await readStaged(dir,'output.pdf');report.staging.outputVerifiedBySize=back.size===output.size;}
  }
  report.status='complete';report.reason??='original-retained';
  status(report.selected==='original'?'Original retained: '+report.reason:'Smaller candidate: '+report.outputBytes+' bytes ('+report.selected+'). Independent visual verification still required.');
 }catch(e){output=null;report.selected='original';report.outputBytes=file.size;report.reason=String(e.message??e).slice(0,180);report.status=signal.aborted?'cancelled':/^(inspection-budget:|object-or-page-budget|graph-budget)/.test(report.reason)?'retained-budget':'failed';status(report.status+': '+report.reason+' — original retained.');}
 finally{
  if(deadline)clearTimeout(deadline);
  if(qpdfPool)await qpdfPool.close().catch(()=>{});
  if(imgPool)await imgPool.close().catch(()=>{});
  if(plan.integrated)report.sha256Summary=shaTracker.summary();
  report.wallMs=performance.now()-start;report.memory=monitor.stop();
  if(abortRequestedAt!==null)report.cancelLatencyMs=Math.round(performance.now()-abortRequestedAt);
  if(vault){report.vault.storage=vaultStore.stats();try{await profiler.measure('OPFS vault cleanup',()=>vault.close());report.vault.cleanup={files:vaultStore.stats().files,reservedBytes:vaultBudget.used};vaultBudget.close();}catch(e){report.vault.cleanup={error:String(e.message??e)};report.status='failed';output=null;status('Vault cleanup failed');}}
  const clean=await profiler.measure('Staging cleanup',()=>cleanupStaging(runId));if(dir&&!clean.removed){report.status='failed';output=null;status('Staging cleanup failed; inspect report.');}report.staging.cleanup=clean;report.staging.leftovers=clean.leftovers??null;report.wallThroughCleanupMs=performance.now()-start;report.performance=profiler.summary(report.wallThroughCleanupMs);$('profileBreakdown').textContent=JSON.stringify(report.performance,null,2);if(abortRequestedAt!==null)report.cancelThroughCleanupMs=Math.round(performance.now()-abortRequestedAt);
  $('staging').textContent='Staging: '+report.staging.mode+' · staged '+report.staging.staged.length+' file(s) · cleanup '+(clean.removed?'done':'n/a')+' · leftovers '+(report.staging.leftovers?.length??'unknown');
  $('result').textContent=JSON.stringify({status:report.status,retention:report.retention,selected:report.selected,reason:report.reason,sourceBytes:report.source.bytes,outputBytes:report.outputBytes,candidates:report.candidates,pages:report.source.inventory?.pageCount??null,filters:report.source.inventory?.filters??null,wallMs:Math.round(report.wallMs)},null,2);
  if(ownController){busy=false;controller=null;}
  abortRequestedAt=null;sync();
 }
 return report;
}
$('run').onclick=async()=>{
 const file=$('file').files[0];if(busy||!assets||!file)return;output=null;report=null;
 const r=await runOnce(file);
 if(r?.status)sessionRuns.push({at:new Date().toISOString(),sourceName:file.name,sourceBytes:file.size,plannerMode:r.plannerMode,profile:r.profile,jpegProfile:r.jpegProfile,route:r.route,retention:r.retention,status:r.status,selected:r.selected,outputBytes:r.outputBytes,ratio:+(r.outputBytes/file.size).toFixed(4),wallMs:Math.round(r.wallMs),wallThroughCleanupMs:Math.round(r.wallThroughCleanupMs??r.wallMs),candidates:r.candidates,stagingMode:r.staging.mode,patchMethods:Object.values(r.cupePasses).map(p=>p?.patch?.method??null)});
 sync();
};
$('stability').onclick=async()=>{
 const file=$('file').files[0];if(busy||!assets||!file)return;
 busy=true;controller=new AbortController();const signal=controller.signal;sync();
 const runs=[];status('Stability: 0/50 runs…');
 try{
  for(let i=0;i<50;i++){
   signal.throwIfAborted();output=null;
   const r=await runOnce(file,{signal});
   runs.push({run:i+1,status:r.status,selected:r.selected,outputBytes:r.outputBytes,outputSha256:r.outputSha256??null,wallMs:Math.round(r.wallMs)});
   sessionRuns.push({at:new Date().toISOString(),sourceName:file.name,sourceBytes:file.size,plannerMode:r.plannerMode,profile:r.profile,jpegProfile:r.jpegProfile,route:r.route,retention:r.retention,stabilityRun:i+1,status:r.status,selected:r.selected,outputBytes:r.outputBytes,wallMs:Math.round(r.wallMs),wallThroughCleanupMs:Math.round(r.wallThroughCleanupMs??r.wallMs),candidates:r.candidates,stagingMode:r.staging.mode});
   status('Stability: '+(i+1)+'/50 runs…');
  }
 }catch(e){runs.push({status:signal.aborted?'cancelled':'failed',reason:String(e.message??e).slice(0,120)});}
 finally{
  const ok=runs.filter(x=>x.status==='complete');
  const distinctBytes=new Set(ok.map(x=>x.outputBytes)).size;
  const distinctSha=new Set(ok.filter(x=>x.outputSha256).map(x=>x.outputSha256)).size;
  const stability={runs:runs.length,completed:ok.length,failures:runs.length-ok.length,distinctOutputBytes:distinctBytes,distinctOutputSha256:distinctSha,wallMsMedian:ok.length?ok.map(x=>x.wallMs).sort((a,b)=>a-b)[Math.floor(ok.length/2)]:null,note:'Output bytes may differ only in the random trailer /ID; distinct SHA-256 values across runs are expected for that reason alone. Pass criteria: 0 failures and 1 distinct output size.'};
  if(report)report.stability=stability;
  $('result').textContent=JSON.stringify({stability},null,2);
  status('Stability done: '+ok.length+'/50 complete, '+distinctBytes+' distinct output size(s), '+distinctSha+' distinct SHA-256(s).');
  busy=false;controller=null;sync();
 }
};
$('cancel').onclick=()=>{abortRequestedAt=performance.now();controller?.abort();};
$('pdf').onclick=()=>output&&save(output,'cupe-c19-candidate.pdf');
$('report').onclick=()=>report&&save(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'cupe-c19-9-2-real-'+Date.now()+'.json');
$('combined').onclick=()=>{if(!sessionRuns.length)return;save(new Blob([JSON.stringify({revision:'cupe-c19-9-2-preview',lab:'real-pdf-v5107-general',generatedAt:new Date().toISOString(),device:{deviceMemoryGiB:dm,logicalCores:navigator.hardwareConcurrency??null},runs:sessionRuns},null,2)],{type:'application/json'}),'cupe-c19-9-2-combined-'+Date.now()+'.json');};
sync();
// Automation hooks (CDP / Playwright): read-only views of lab state.
window.__cupeV5107={version:'cupe-c19-9-2-preview',get report(){return report},get sessionRuns(){return sessionRuns},get output(){return output},get busy(){return busy},get assetsReady(){return !!assets}};
