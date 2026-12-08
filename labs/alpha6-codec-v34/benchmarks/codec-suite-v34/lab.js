import {compressExperimental as v3} from '../../src/pdf/v3/compression.js';
import {compressExperimental as v4} from '../../src/pdf/v4/compression.js';
import {createMemoryMonitor} from './memory.js';
const $=id=>document.getElementById(id),MiB=1048576,dm=Number(navigator.deviceMemory)||null;
const capable=Boolean(isSecureContext&&navigator.storage?.getDirectory&&navigator.storage?.estimate&&typeof Worker==='function'&&typeof CompressionStream==='function'&&typeof DecompressionStream==='function');
let root=null,fixtureName=null,source=null,outputs=[],report=null,busy=false,controller=null,smallPassed=false;
const key='cupe-codec-lab-active-v34',outputKey=key+'-outputs';
function outputNames(){try{const a=JSON.parse(localStorage.getItem(outputKey)||'[]');return Array.isArray(a)?a.filter(n=>typeof n==='string'&&/^cupe-codec-v[34]-[0-9a-f-]{36}$/.test(n)):[];}catch{return [];}}
function rememberOutput(name){try{localStorage.setItem(outputKey,JSON.stringify([...new Set([...outputNames(),name])]));}catch{}}
function clearOutputNames(){try{localStorage.removeItem(outputKey);}catch{}}
function old(){try{return localStorage.getItem(key);}catch{return null;}}
function store(v){try{localStorage.setItem(key,v);}catch{}}
function forget(){try{localStorage.removeItem(key);}catch{}}
function sync(){for(const id of ['pattern','size','mode','engine'])$(id).disabled=busy;$('run').disabled=busy||!capable||(!!old()||outputNames().length>0);$('cancel').disabled=!busy;$('source').disabled=busy||!source;$('report').disabled=busy||!report;$('clear').disabled=busy||(!fixtureName&&!outputs.length&&!old()&&!outputNames().length);$('size').options[1].disabled=!dm||dm<4||!smallPassed;}
const status=(s,p)=>{$('status').textContent=s;if(Number.isFinite(p))$('progress').value=p;};
$('device').textContent=(dm?dm+' GiB reported device-memory hint':'Unknown memory — small fixtures only')+' · '+(capable?'Required APIs detected':'Use current Chrome or Edge over HTTPS')+'. Full resolution unlocks after a successful small run.';
function task(message,signal){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return;}
  const w=new Worker(new URL('./fixture-worker.js',import.meta.url),{type:'module'});let done=false,timer;
  function finish(e,r){if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',abort);w.terminate();e?reject(e):resolve(r);}
  const abort=()=>finish(signal.reason??new DOMException('Aborted','AbortError'));signal.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>finish(Error('fixture deadline')),45000);
  w.onmessage=({data:m})=>{if(m?.progress!==undefined)status('Generating '+m.progress+'/'+m.total,10*m.progress/m.total);else m?.ok?finish(null,m):finish(Error(m?.error??'fixture error'));};
  w.onerror=()=>finish(Error('fixture worker error'));try{w.postMessage(message);}catch(e){finish(e);}
 });
}
function save(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
async function cleanup(){
 let ok=true;
 for(const o of outputs){try{if(!await o.release())ok=false;}catch{ok=false;}}
 outputs=[];source=null;$('outputs').replaceChildren();
 let staleOk=true;for(const name of outputNames()){try{root??=await navigator.storage.getDirectory();await root.removeEntry(name,{recursive:true});}catch(e){if(e?.name!=='NotFoundError')staleOk=false;}}
 if(staleOk)clearOutputNames();else ok=false;
 const name=fixtureName??old();
 if(name&&/^cupe-codec-v34-fixture-[0-9a-f-]{36}$/.test(name)){
  try{root??=await navigator.storage.getDirectory();await root.removeEntry(name,{recursive:true});fixtureName=null;forget();}catch(e){if(e?.name==='NotFoundError'){fixtureName=null;forget();}else ok=false;}
 }
 return ok;
}
function render(){
 $('rows').replaceChildren();$('outputs').replaceChildren();
 for(const r of report?.results??[]){const tr=document.createElement('tr'),codes=r.batches?.flatMap(b=>b.decisions??[]).map(d=>d.selected)??[];for(const v of [r.engine+' '+r.mode,r.outputBytes??'—',r.wallMs===undefined?'—':(r.wallMs/1000).toFixed(2),r.selected==='original'?'Original: '+r.reason:codes.join(', ')]){const td=document.createElement('td');td.textContent=v;tr.append(td);}$('rows').append(tr);}
 for(const r of outputs){const b=document.createElement('button');b.textContent='Download '+r.engine+' '+r.mode+' PDF';b.disabled=busy;b.onclick=()=>save(r.blob,'cupe-'+r.engine+'-'+report.fixture.pattern+'-'+report.fixture.width+'-'+r.mode+'.pdf');$('outputs').append(b);}
}
$('run').onclick=async()=>{
 if(busy||!capable||old()||outputNames().length)return;const w=Number($('size').value),pattern=$('pattern').value,mode=$('mode').value,engine=$('engine').value;
 if(w!==1024&&(!dm||dm<4||!smallPassed))return;
 if(w===2660&&!confirm('Full-resolution research test. Continue only if the small test succeeded and your phone is cool.'))return;
 busy=true;controller=new AbortController();const signal=controller.signal,start=performance.now();sync();
 const monitor=createMemoryMonitor($('memory'));monitor.start();
 const hidden=()=>{if(document.hidden)controller?.abort();};document.addEventListener('visibilitychange',hidden);
 report={revision:'alpha6-codec-suite-v34',date:new Date().toISOString(),device:{deviceMemoryGiB:dm,logicalCores:navigator.hardwareConcurrency??null,userAgent:navigator.userAgent},fixture:{pattern,width:w,pages:2},results:[],status:'running',memoryNote:'Page heap samples, optional browser-wide estimates, worker end samples, retained payloads and explicit layer/canvas estimates are NOT Android PSS/RSS; scopes overlap and must not be summed.'};
 try{
  root=await navigator.storage.getDirectory();const q=await navigator.storage.estimate(),estimated=2*w*(w===1024?1414:3760)+65536;
  if(!Number.isFinite(q.quota)||!Number.isFinite(q.usage)||q.quota-q.usage<estimated*(engine==='both'?11:6)+64*MiB)throw Error('Insufficient estimated storage');
  fixtureName='cupe-codec-v34-fixture-'+crypto.randomUUID();store(fixtureName);status('Generating fixture',0);
  const f=await task({name:fixtureName,pages:2,width:w,pattern},signal);source=f.file;report.fixture.bytes=source.size;report.fixture.height=f.height;
  report.fixture.sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await source.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
  const modes=mode==='all'?['adaptive-lossless','high','balanced','maximum']:[mode];
  const jobs=(engine==='both'?['v3','v4']:[engine]).flatMap(e=>modes.map(m=>({e,m})));
  for(let i=0;i<jobs.length;i++){
   signal.throwIfAborted();const {e,m}=jobs[i],t=performance.now();monitor.mark(e+' '+m+' start');status(e+' '+m+' — starting',10+90*i/jobs.length);
   const {blob,release,...r}=await (e==='v3'?v3:v4)(source,{mode:m,signal,onStage:s=>{if(s.stage==='temporary-output-created')rememberOutput(s.name);monitor.mark(e+' '+m+' '+s.stage);},onProgress:({page,total})=>status(e+' '+m+' — page '+page+'/'+total,10+90*(i+page/total)/jobs.length)});
   const row={...r,engine:e,mode:m,wallMs:performance.now()-t,jsHeapBytes:performance.memory?.usedJSHeapSize??null};
   const decisions=r.batches?.flatMap(b=>b.decisions??[])??[];
   const layerBytes=Math.max(0,...decisions.map(d=>d.mrcAttempt?.trackedLayerBytes??0));
   const bandBytes=Math.max(0,...decisions.map(d=>d.mrcAttempt?.trackedBandBytes??0));
   row.memoryCounters={peakRetainedPayloadBytes:r.peakRetainedBytes??null,peakReportedMrcLayerBytes:layerBytes||null,peakReportedMrcBandBytes:bandBytes||null,workerEndHeapSamples:r.batches?.map(b=>b.workerHeapBytes??null)??[],nativeCanvasReservationUpperEstimateBytes:m==='adaptive-lossless'||pattern==='binary'?null:8*w*f.height+128*w,scope:'partial counters/estimates; not peak combined RAM; canvas estimate is a theoretical bound for two full-resolution RGBA canvases, not observed allocation'};
   monitor.mark(e+' '+m+' end');
   report.results.push(row);
   if(r.selected==='experimental'){outputs.push({engine:e,mode:m,blob,release});}
   else {if(release)await release();if(!['no-smaller-lossless-candidate','no-smaller-candidate','output-not-smaller'].includes(r.reason))throw Error('Engine fallback: '+r.reason);}
   render();
  }
  report.status='complete';if(w===1024)smallPassed=true;status('Complete. Download JSON and selected PDFs, then release session files.',100);
 }catch(e){report.status=signal.aborted?'cancelled':'failed';report.error=String(e?.message??e);status(report.status+': '+report.error);}
 finally{report.memory=monitor.stop();report.wallMs=performance.now()-start;busy=false;controller=null;document.removeEventListener('visibilitychange',hidden);render();sync();}
};
$('cancel').onclick=()=>controller?.abort();
$('source').onclick=()=>source&&save(source,'cupe-codec-source.pdf');
$('report').onclick=()=>report&&save(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'cupe-codec-suite-v34-'+Date.now()+'.json');
$('clear').onclick=async()=>{if(busy)return;if(!confirm('Release temporary source and output files? Download wanted files first. Close other lab tabs.'))return;busy=true;sync();const ok=await cleanup();busy=false;status(ok?'Session files released.':'Cleanup incomplete; close other lab tabs and review site storage.');sync();};
sync();
