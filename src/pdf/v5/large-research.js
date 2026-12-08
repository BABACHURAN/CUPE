// Isolated large-file research entry point. Never called by production safe mode.
const MiB=1048576;
export const abpLimits=Object.freeze({sourceBytes:1100*MiB,pages:1000,imageBytes:16*MiB,retainedBytes:16*MiB,maxBatchPages:2,maxBatchBytes:32*MiB,timeoutMs:600000,batchTimeoutMs:60000,reserveBytes:32*MiB});
let active=false;
function abortReason(signal){return signal.reason??new DOMException('Aborted','AbortError');}
function delay(ms,signal){return new Promise((resolve,reject)=>{
 if(signal.aborted){reject(abortReason(signal));return;}
 const finish=()=>{signal.removeEventListener('abort',abort);resolve();};
 const timer=setTimeout(finish,ms);
 const abort=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);reject(abortReason(signal));};
 signal.addEventListener('abort',abort,{once:true});
});}
function task(message,signal,timeout,workerUrl=new URL('./large-batch-worker.js',import.meta.url)){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(abortReason(signal));return;}
  let worker;
  try{worker=new Worker(workerUrl,{type:'module'});}catch(e){reject(e);return;}
  let timer,done=false;
  function finish(error,result){
   if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',abort);
   worker.terminate();
   if(error)reject(error);else resolve(result);
  }
  const abort=()=>finish(abortReason(signal));
  signal.addEventListener('abort',abort,{once:true});
  worker.onmessage=({data})=>data?.ok===true?finish(null,data.result):finish(Error(data?.error??'worker-error'));
  worker.onerror=e=>finish(Error('worker-crashed:'+String(e.message??'no-error-detail').slice(0,120)));
  worker.onmessageerror=()=>finish(Error('worker-message-error'));
  timer=setTimeout(()=>finish(Error('batch-watchdog-timeout')),timeout);
  try{worker.postMessage(message);}catch(e){finish(e);}
 });
}
export async function compressLargeResearch(source,{mode='all',workerUrl,signal=new AbortController().signal,cooldownMs=0,onProgress=()=>{},onStage=()=>{}}={}){
 if(!(source instanceof Blob)||source.size<1)throw new TypeError('Expected nonempty PDF Blob');
 if(!['baseline','mono','resize','dedup','exact','all'].includes(mode))throw Error('research-mode');
 if(![0,500,1000,2000].includes(cooldownMs))throw new RangeError('Unsupported cooldown');
 if(signal.aborted)throw abortReason(signal);
 const started=performance.now(),check=()=>{if(signal.aborted)throw abortReason(signal);if(performance.now()-started>=abpLimits.timeoutMs)throw Error('job-deadline');};
 const batches=[],decisions=[],dedupIndex=[];let root,name,changedImages=0,position=0,cleanupFailed=false,peakRetainedBytes=0,explicitSliceReadBytes=0;
 const fallback=reason=>({blob:source,selected:'original',reason,sourceBytes:source.size,outputBytes:source.size,batches,decisions,mode,changedImages:0,elapsedMs:performance.now()-started,cleanupFailed,release:async()=>{}});
 if(source.size>abpLimits.sourceBytes)return fallback('source-budget');
 if(active)return fallback('job-already-running');
 active=true;
 const remove=async()=>{
  if(root&&name){try{await root.removeEntry(name,{recursive:true});name=null;}catch(e){if(e?.name==='NotFoundError')name=null;else cleanupFailed=true;}}
  return !cleanupFailed;
 };
 try{
  if(!globalThis.navigator?.storage?.getDirectory||!navigator.storage.estimate||typeof Worker!=='function')return fallback('opfs-unavailable');
  const estimate=await navigator.storage.estimate();check();
  if(!Number.isFinite(estimate.quota)||!Number.isFinite(estimate.usage)||estimate.quota-estimate.usage<source.size+abpLimits.reserveBytes)return fallback('storage-budget');
  root=await navigator.storage.getDirectory();check();
  name='cupe-v59-'+crypto.randomUUID();const dir=await root.getDirectoryHandle(name,{create:true});check();
  const fileHandle=await dir.getFileHandle('candidate.pdf',{create:true});check();
  const offsets=[0];let startPage=0,count=null;
  const budget={sourceBytes:abpLimits.sourceBytes,pages:abpLimits.pages,imageBytes:abpLimits.imageBytes,retainedBytes:abpLimits.retainedBytes,timeoutMs:abpLimits.batchTimeoutMs};
  const deadline=()=>Math.max(1,Math.min(abpLimits.batchTimeoutMs,abpLimits.timeoutMs-(performance.now()-started)));
  while(count===null||startPage<count){
   check();onStage({stage:'batch-start',page:startPage,total:count??0});
   const r=await task({kind:'batch',source,fileHandle,startPage,position,maxBatchPages:abpLimits.maxBatchPages,maxBatchBytes:abpLimits.maxBatchBytes,budget,mode,dedupIndex},signal,deadline(),workerUrl);check();
   if(!r||r.startPage!==startPage||!Number.isSafeInteger(r.count)||r.count<1||r.count>abpLimits.pages||(count!==null&&count!==r.count)||!Number.isSafeInteger(r.endPage)||r.endPage<=startPage||r.endPage>r.count||r.endPage-startPage>abpLimits.maxBatchPages||!Number.isSafeInteger(r.position)||r.position<=position||r.position>=source.size||!Number.isSafeInteger(r.batchBytes)||r.batchBytes>abpLimits.maxBatchBytes)throw Error('invalid-batch-result');
   count=r.count;
   const expected=3*(r.endPage-startPage)+(startPage===0?2:0);
   if(!Array.isArray(r.offsets)||r.offsets.length!==expected)throw Error('invalid-batch-index');
   for(const [id,at] of r.offsets){
    if(id!==offsets.length||!Number.isSafeInteger(at)||at<position||at>=r.position||at<=offsets[offsets.length-1])throw Error('invalid-batch-index');
    offsets.push(at);
   }
   if(!Array.isArray(r.decisions)||r.decisions.length!==r.endPage-r.startPage||!Array.isArray(r.addedIndex)||dedupIndex.length+r.addedIndex.length>1000)throw Error('invalid-decision-result');decisions.push(...r.decisions);dedupIndex.push(...r.addedIndex);
   position=r.position;startPage=r.endPage;changedImages+=r.changedImages;peakRetainedBytes=Math.max(peakRetainedBytes,r.retainedReplacementBytes);explicitSliceReadBytes+=r.explicitSliceReadBytes;
   batches.push({startPage:r.startPage,endPage:r.endPage,batchBytes:r.batchBytes,outputPosition:position,changedImages:r.changedImages,elapsedMs:r.elapsedMs,retainedReplacementBytes:r.retainedReplacementBytes});
   onProgress({page:startPage,total:count,changedImages});onStage({stage:'batch-flushed-worker-terminated',page:startPage,total:count});
   if(startPage<count&&cooldownMs){onStage({stage:'cooldown',page:startPage,total:count});await delay(cooldownMs,signal);}
  }
  check();if(!changedImages){await remove();return fallback('no-smaller-lossless-candidate');}
  onStage({stage:'finalize',page:count,total:count});
  const final=await task({kind:'finalize',fileHandle,count,position,offsets,sourceBytes:source.size},signal,deadline());
  check();const file=await fileHandle.getFile();check();
  if(!final||file.size!==final.size||file.size>=source.size)throw Error('invalid-final-output');
  // Caller must keep the OPFS file until it has finished saving/reading the result.
  return {blob:file,selected:'v59-canonical-candidate',reason:'verified-image-streams',sourceBytes:source.size,outputBytes:file.size,changedImages,batches,decisions,mode,cooldownMs,peakRetainedBytes,explicitSliceReadBytes,elapsedMs:performance.now()-started,release:remove};
 }catch(e){
  await remove();
  if(signal.aborted)throw abortReason(signal);
  return fallback(String(e?.message??e));
 }finally{active=false;}
}
