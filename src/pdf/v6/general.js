// Reusable DOM-free general PDF optimizer, derived from validated V5.4 batch path.
// No full page rasterization. General PDF input admission is NOT the 1 GiB canonical cap.
import {verifyPinnedAssets,sha256} from './assets.js';
import {hashBlob} from '../v5/blob-sha256.js';
import {eligibleMonoImages} from '../v5/mono-embedded.js';
import {eligibleImages,makePatch,sameCustomInventory} from '../v5/embedded.js';
import {inspectPdfJson,sameInventory} from '../v5/inspect.js';
import {planExtractionBatches} from '../v5/extraction-plan.js';
const MiB=1048576;
function task(url,message,signal,timeout,module=false){
 return new Promise((resolve,reject)=>{let w,t,done=false;const finish=(e,r)=>{if(done)return;done=true;clearTimeout(t);signal.removeEventListener('abort',abort);w?.terminate();e?reject(e):resolve(r);};const abort=()=>finish(signal.reason??new DOMException('Aborted','AbortError'));try{signal.throwIfAborted();w=new Worker(url,module?{type:'module'}:undefined);signal.addEventListener('abort',abort,{once:true});t=setTimeout(()=>finish(Error('worker-deadline')),timeout);w.onmessage=({data:r})=>r?.ok?finish(null,r):finish(Error(r?.error??'worker-error'));w.onerror=e=>finish(Error('worker-crashed:'+String(e.message??'no-error-detail').slice(0,120)));w.onmessageerror=()=>finish(Error('worker-message-error'));w.postMessage(message);}catch(e){finish(e);}});
}
export async function compressGeneral(file,{assets,workers={},profile='exact',deviceMemory=Number(globalThis.navigator?.deviceMemory)||null,allowLarge=false,signal=new AbortController().signal,onProgress=()=>{}}={}){
 const start=performance.now(),base=(deviceMemory&&deviceMemory>=4?16:8)*MiB,cap=allowLarge&&deviceMemory>=4?48*MiB:base;
 const report={revision:'alpha6-v60-general-r1',route:'general',profile,sourceBytes:file.size,outputBytes:file.size,selected:'original',status:'running',inputCapBytes:cap,source:{bytes:file.size,sha256:null},stages:[],custom:{decisions:[]},quality:'native/structure checks only; independent renderer not run on this user file'};
 let output=file;
 const finish=(status,reason)=>{report.status=status;report.reason=reason;report.wallMs=performance.now()-start;return {blob:output,report,release:async()=>true};};
 if(!(file instanceof Blob)||!file.size||!['exact','guarded','adaptive'].includes(profile))throw Error('general-input');
 if(file.size>cap)return finish('complete','general-source-budget');
 if(!await verifyPinnedAssets(assets))return finish('complete','general-engine-not-prepared');
 const child=new AbortController(),abort=()=>child.abort(signal.reason??new DOMException('Aborted','AbortError'));signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
 const timer=setTimeout(()=>child.abort(Error('job-deadline')),300000),s=child.signal;
 const digest=async b=>b.size>base?hashBlob(b,{signal:s}):sha256(await b.arrayBuffer());
 const run=async(phase,b,label,extra={})=>{s.throwIfAborted();onProgress({stage:label});const r=await task(workers.qpdf??new URL('./qpdf-worker.js',import.meta.url),{phase,input:b,js:assets[0],wasm:assets[1],fastCapBytes:base,...extra},s,90000);report.stages.push({phase:label,...r.metrics});return r;};
 const inspectRaw=async(b,label)=>JSON.parse(new TextDecoder().decode((await run('inspect',b,label)).result));
 const inspect=async(b,label)=>inspectPdfJson(await inspectRaw(b,label),{large:b.size>16*MiB});
 try{
  s.throwIfAborted();if(!new TextDecoder().decode(await file.slice(0,8).arrayBuffer()).startsWith('%PDF-'))return finish('complete','not-pdf');
  report.source.sha256=await digest(file);const originalJson=await inspectRaw(file,'Inspect original');report.source.encrypted=originalJson.encrypt?.encrypted??null;
  if(report.source.encrypted===true)return finish('complete','encrypted-original-retained');
  const a=inspectPdfJson(originalJson,{large:file.size>16*MiB});report.source.inventory=a;
  if(a.protectedFeatures.length)return finish('complete','protected-or-complex-features');
  await run('check',file,'Check original structure');
  try{const r=await run('compress',file,'Structural reference compression'),candidate=new Blob([r.result],{type:'application/pdf'});if(candidate.size<file.size){const b=await inspect(candidate,'Inspect reference');if(sameInventory(a,b)){await run('check',candidate,'Check reference');const hash=await digest(candidate);output=candidate;report.selected='qpdf-reference-candidate';report.outputBytes=output.size;report.outputSha256=hash;report.candidateInventory=b;}else report.referenceError='inventory-mismatch';}else report.referenceError='not-smaller';}catch(e){s.throwIfAborted();report.referenceError=String(e.message??e).slice(0,120);}
  report.reference={selected:report.selected,outputBytes:report.outputBytes,reason:report.referenceError??null};
  const selection=eligibleImages(originalJson,{guarded:profile!=='exact'}),monos=eligibleMonoImages(originalJson);selection.images=[...monos,...selection.images].slice(0,8);selection.totalMonoEligible=monos.length;selection.totalEligible+=monos.length;selection.deferred=Math.max(0,selection.totalEligible-selection.images.length);report.custom={...selection,images:undefined,decisions:[],limits:{maxImages:8,maxDecodedImageBytes:8*MiB,maxPatchChars:7*MiB}};
  const groups=planExtractionBatches(selection.images,{maxImages:deviceMemory>=4?4:2,maxDecodedBytes:(deviceMemory>=4?4:2)*MiB});report.custom.extraction={plannedBatches:groups.map(g=>g.map(x=>x.id)),calls:0,fallbacks:0};
  const extract=async ids=>{report.custom.extraction.calls++;return JSON.parse(new TextDecoder().decode((await run('extract',file,'Extract '+ids.length+' image(s)',{objectIds:ids})).result));};
  const objects={};let header=null,patchBytes=0;
  for(const group of groups){s.throwIfAborted();let bundle=null;try{bundle=await extract(group.map(x=>x.id));}catch(e){s.throwIfAborted();report.custom.extraction.fallbacks++;}
   for(const spec of group){s.throwIfAborted();try{
    const data=bundle?.qpdf?.[1]?.[spec.id],extracted=data?{qpdf:[bundle.qpdf[0],{[spec.id]:data}]}:await extract([spec.id]);if(data)delete bundle.qpdf[1][spec.id];
    onProgress({stage:'Optimize '+spec.id});const r=await task(workers.image??new URL('./image-worker.js',import.meta.url),{spec,extracted,guarded:profile!=='exact',layered:profile==='adaptive'},s,45000,true);
    if(r.object){const cost=JSON.stringify(r.object).length;if(patchBytes+cost>7*MiB){report.custom.decisions.push({id:spec.id,selected:'original',reason:'patch-budget'});continue;}objects[spec.id]=r.object;patchBytes+=cost;header=r.header;}
    report.custom.decisions.push(r.decision);
   }catch(e){s.throwIfAborted();report.custom.decisions.push({id:spec.id,selected:'original',reason:String(e.message??e).slice(0,120)});}}
   bundle=null;
  }
  if(header&&Object.keys(objects).length){try{const r=await run('patch',file,'Write custom PDF',{patch:JSON.stringify(makePatch(header,objects))}),candidate=new Blob([r.result],{type:'application/pdf'});report.custom.candidateBytes=candidate.size;
    if(candidate.size<output.size){const b=await inspect(candidate,'Inspect custom candidate');if(sameCustomInventory(a,b)){await run('check',candidate,'Check custom candidate');const hash=await digest(candidate);output=candidate;report.selected='cupe-embedded-candidate';report.outputBytes=output.size;report.outputSha256=hash;report.candidateInventory=b;report.custom.reason='selected';}else report.custom.reason='inventory-mismatch';}else report.custom.reason='reference-or-original-smaller';
   }catch(e){s.throwIfAborted();report.custom.reason=String(e.message??e).slice(0,120);}}else report.custom.reason='no-image-replacement';
  s.throwIfAborted();return finish('complete',output===file?'original-retained':'smaller-structural-candidate');
 }catch(e){output=file;report.selected='original';report.outputBytes=file.size;delete report.outputSha256;delete report.candidateInventory;const reason=String(e.message??e).slice(0,180);return finish(signal.aborted?'cancelled':s.aborted?'retained-budget':'failed',reason);}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}
