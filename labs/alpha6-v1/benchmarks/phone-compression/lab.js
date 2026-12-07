import {compressAdaptiveBatches} from '../../src/pdf/adaptive-batch.js';
const $=id=>document.getElementById(id),MiB=1048576;
const deviceMemory=Number(navigator.deviceMemory)||null,low=!deviceMemory||deviceMemory<4;
const width=low?1024:2660,height=low?1414:3760,sizes=low?[2,5,10,20]:[2,5,10,20,50];
const directCap=low?32*MiB:64*MiB,sourceCap=low?32*MiB:512*MiB;
const key='cupe-phone-compression-v1-fixture';
let completedPages=0,controller=null,report=null,running=false,fixtureName=null,root=null;
const mib=n=>(n/MiB).toFixed(2)+' MiB';
const capable=Boolean(isSecureContext&&navigator.storage?.getDirectory&&navigator.storage?.estimate&&typeof Worker==='function'&&typeof CompressionStream==='function'&&typeof DecompressionStream==='function');
function remember(name){try{localStorage.setItem(key,name);}catch{}}
function previous(){try{return localStorage.getItem(key);}catch{return null;}}
function forget(){try{localStorage.removeItem(key);}catch{}}
function options(){
 const selected=Number($('size').value)||2;
 $('size').replaceChildren();
 for(const n of sizes){
  const o=document.createElement('option');o.value=n;o.textContent=n+' pages · ~'+(n*width*height/1e6).toFixed(1)+' MB';
  o.disabled=n!==2&&completedPages<sizes[sizes.indexOf(n)-1];$('size').append(o);
 }
 $('size').value=[...$('size').options].some(o=>+o.value===selected&&!o.disabled)?selected:2;
 sync();
}
function sync(){
 const size=Number($('size').value)*width*height;
 $('method').options[0].disabled=size+65536>directCap;
 if($('method').options[0].disabled&&$('method').value==='compare')$('method').value='abp-zero';
 $('limit').textContent='Direct comparison limited to '+mib(directCap)+'. Larger fixtures require successful smaller tests in this tab. ABP only above the direct cap.';
 $('run').disabled=running||!capable||!!previous();
 $('size').disabled=running;$('method').disabled=running;
 $('cancel').disabled=!running;$('clear').disabled=running||!previous()||!capable;
}
$('device').textContent=(deviceMemory?deviceMemory+' GiB approximate device-memory hint':'Unknown device memory — conservative profile')+' · '+(capable?'Required browser APIs detected':'Required APIs unavailable — use current Android Chrome or Edge over HTTPS')+'. OPFS is tested when the run starts.';
$('size').onchange=sync;
function task(url,data,signal,timeout,progress){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return;}
  let w;try{w=new Worker(new URL(url,import.meta.url),{type:'module'});}catch(e){reject(e);return;}
  let done=false,t;
  function finish(e,r){if(done)return;done=true;clearTimeout(t);signal.removeEventListener('abort',abort);w.terminate();e?reject(e):resolve(r);}
  const abort=()=>finish(signal.reason??new DOMException('Aborted','AbortError'));
  signal.addEventListener('abort',abort,{once:true});
  w.onmessage=({data:m})=>{if(m?.progress!==undefined){progress(m.progress,m.total);return;}m?.ok?finish(null,m):finish(Error(m?.error??'worker failed'));};
  w.onerror=()=>finish(Error('Worker failed to load or crashed'));
  w.onmessageerror=()=>finish(Error('Worker message failed'));
  t=setTimeout(()=>finish(Error('Worker deadline exceeded')),timeout);
  try{w.postMessage(data);}catch(e){finish(e);}
 });
}
async function remove(name){
 if(!name||!/^cupe-phone-fixture-[0-9a-f-]{36}$/.test(name))return false;
 try{const r=root??await navigator.storage.getDirectory();await r.removeEntry(name,{recursive:true});if(previous()===name)forget();return true;}
 catch(e){if(e.name==='NotFoundError'){if(previous()===name)forget();return true;}return false;}
}
$('clear').onclick=async()=>{const name=previous();if(!name||!confirm('Clear the interrupted fixture? Close any other phone lab tabs first.'))return;const ok=await remove(name);$('status').textContent=ok?'Interrupted fixture cleared.':'Cleanup failed. Close other lab tabs or clear site storage manually.';sync();};
$('cancel').onclick=()=>controller?.abort();
function status(message,p){$('status').textContent=message;if(Number.isFinite(p))$('progress').value=Math.max(0,Math.min(100,p));}
function statsOf(r){const {blob,release,...stats}=r;return stats;}
$('run').onclick=async()=>{
 if(running||!capable||previous())return;
 const pages=+($('size').value),method=$('method').value,estimated=pages*width*height+65536;
 if(!sizes.includes(pages)||estimated>sourceCap||(pages!==2&&completedPages<sizes[sizes.indexOf(pages)-1])||(method==='compare'&&estimated>directCap))return;
 if(pages>=20&&!confirm('Large research test. Continue only if earlier tests were stable, the phone is cool and enough storage is available.'))return;
 running=true;controller=new AbortController();const signal=controller.signal,started=performance.now();sync();$('report').disabled=true;$('result').textContent='Running…';
 report={revision:'alpha6-phone-compression-v1',date:new Date().toISOString(),device:{deviceMemoryGiB:deviceMemory,hardwareConcurrency:navigator.hardwareConcurrency??null,userAgent:navigator.userAgent},fixture:{pages,width,height,estimatedBytes:estimated,pattern:'deterministic grayscale lines and noise'},method,results:[],samples:[],events:[],status:'running',memoryNote:'performance.memory is optional page JS heap only; not Android PSS, native memory or worker heap.'};
 let phase='storage',page=0,hidden=false;
 const visibility=()=>{if(document.hidden){hidden=true;report.events.push({stage:'page-hidden',ms:performance.now()-started});controller?.abort();}};
 document.addEventListener('visibilitychange',visibility);
 const sample=()=>{const ms=performance.now()-started,heap=performance.memory?.usedJSHeapSize;report.samples.push({ms,phase,page,usedJSHeapBytes:Number.isFinite(heap)?heap:null});$('elapsed').textContent=(ms/1000).toFixed(1)+' s';$('heap').textContent=Number.isFinite(heap)?mib(heap):'Unavailable';};
 const timer=setInterval(sample,1000);sample();
 try{
  const quota=await navigator.storage.estimate();report.storageBefore={usage:quota.usage??null,quota:quota.quota??null};
  if(!Number.isFinite(quota.quota)||!Number.isFinite(quota.usage)||quota.quota-quota.usage<estimated*2+64*MiB)throw Error('Not enough estimated local storage headroom');
  signal.throwIfAborted();root=await navigator.storage.getDirectory();signal.throwIfAborted();
  fixtureName='cupe-phone-fixture-'+crypto.randomUUID();remember(fixtureName);
  phase='generate';status('Generating synthetic PDF locally…',0);
  let generated=await task('./fixture-worker.js',{name:fixtureName,pages,width},signal,180000,(p,t)=>{page=p;status('Generating page '+p+' / '+t,20*p/t);});
  const file=generated.file;generated=null;
  if(file.size>sourceCap||file.size>estimated)throw Error('Actual source exceeds lab admission cap');
  report.fixture.bytes=file.size;
  const variants=method==='compare'?['direct','abp-zero']:[method];
  for(let i=0;i<variants.length;i++){
   signal.throwIfAborted();phase=variants[i];page=0;const start=performance.now(),base=20+80*i/variants.length,span=80/variants.length;
   status(phase+' — preparing',base);
   const update=(p,t)=>{page=p;status(phase+' — page '+p+' / '+t,base+span*p/t);};
   let r;
   if(phase==='direct'){
    let m=await task('./direct-worker.js',{file,cap:directCap,imageCap:low?8*MiB:16*MiB},signal,95000,update);
    r={...m.stats,blob:m.blob};m=null;
   }else{
    r=await compressAdaptiveBatches(file,{signal,cooldownMs:phase==='abp-cooldown'?1000:0,onProgress:({page,total})=>update(page,total),onStage:e=>{report.events.push({...e,ms:performance.now()-started});}});
   }
   const info={variant:phase,...statsOf(r),wallMs:performance.now()-start};
   report.results.push(info);
   const accepted=r.selected===(phase==='direct'?'lossless-scan':'abp-lossless')&&r.changedImages===pages&&r.outputBytes<file.size;
   if(r.release){const cleanup=await r.release();info.outputCleanup=cleanup;if(!cleanup)throw Error('Output cleanup failed');}
   r=null;sample();
   if(!accepted)throw Error('Candidate not accepted: '+info.reason);
  }
  report.status='complete';completedPages=Math.max(completedPages,pages);status('Completed — download the report before increasing size.',100);
 }catch(e){report.status=signal.aborted?'cancelled':'failed';report.error=hidden?'Page moved to background; safety cancellation':String(e?.message??e);status(report.status+': '+report.error);}
 finally{
  phase='cleanup';report.fixtureCleanup=fixtureName?await remove(fixtureName):true;fixtureName=null;
  if(!report.fixtureCleanup){report.status='cleanup-failed';status('Cleanup failed; use the clear button after closing other lab tabs.');}
  report.wallMs=performance.now()-started;sample();clearInterval(timer);document.removeEventListener('visibilitychange',visibility);
  $('result').textContent=JSON.stringify({status:report.status,inputBytes:report.fixture.bytes??null,results:report.results.map(r=>({variant:r.variant,selected:r.selected,outputBytes:r.outputBytes,wallMs:Math.round(r.wallMs),changedImages:r.changedImages,batches:r.batches?.length??0})),error:report.error??null,fixtureCleanup:report.fixtureCleanup},null,2);
  running=false;controller=null;$('report').disabled=false;options();
 }
};
$('report').onclick=()=>{if(!report)return;const u=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='cupe-alpha6-phone-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);};
options();
