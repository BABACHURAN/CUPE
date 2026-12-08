import {eligibleMonoImages} from '../../src/pdf/v5/mono-embedded.js';
import {planExtractionBatches} from '../../src/pdf/v5/extraction-plan.js';
import {hashBlob} from '../../src/pdf/v5/blob-sha256.js';
import {eligibleImages,makePatch,sameCustomInventory} from '../../src/pdf/v5/embedded.js';
import {inspectPdfJson,sameInventory} from '../../src/pdf/v5/inspect.js';
import {createMemoryMonitor} from '../codec-suite-v34/memory.js';
import {samples} from './samples.js';
const $=id=>document.getElementById(id),MiB=1048576,dm=Number(navigator.deviceMemory)||null,baseLimit=(dm&&dm>=4?16:8)*MiB;
const getLimit=()=>dm&&dm>=4&&$('large').checked?48*MiB:baseLimit;
const assetBase='https://raw.githubusercontent.com/BABACHURAN/chirags-toolbox/5624c662bf3d7289bf19c4ed0b282301d2525ed2/assets/';
const specs=[['qpdf.js','c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884',65536],['qpdf.wasm','69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd',2*MiB]];
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
let assets=null,busy=false,controller=null,output=null,report=null;
const status=s=>$('status').textContent=s;
function sync(){$('profile').disabled=busy;$('large').disabled=busy||!dm||dm<4;$('setup').disabled=busy||!!assets;$('run').disabled=busy||!assets||!$('file').files.length;$('file').disabled=busy;$('cancel').disabled=!busy;$('pdf').disabled=busy||!output;$('report').disabled=busy||!report;}
function save(b,n){const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
$('device').textContent='Device-memory hint: '+(dm??'unknown')+' GiB · input cap '+baseLimit/MiB+' MiB (optional large research test: 48 MiB on >=4 GiB hint) · source file and engine stay on device during processing.';
for(const s of samples){const li=document.createElement('li'),a=document.createElement('a');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=s.name;li.append(a,document.createTextNode(' — '+s.size+' · '+s.kind));$('samples').append(li);}
async function loadAssets(signal){
 const cache=await caches.open('cupe-real-v5-qpdf-pinned-1'),loaded=[];
 for(const [name,expected,max] of specs){signal.throwIfAborted();const url=assetBase+name;let r=await cache.match(url),b;
  if(r){b=await r.arrayBuffer();if(b.byteLength>max||await hash(b)!==expected){await cache.delete(url);b=null;}}
  if(!b){r=await fetch(url,{signal,cache:'no-store'});if(!r.ok)throw Error('engine-download-'+name);b=await r.arrayBuffer();if(b.byteLength>max||await hash(b)!==expected)throw Error('engine-hash-'+name);await cache.put(url,new Response(b));}
  loaded.push(b);
 }return loaded;
}
function worker(phase,input,signal,extra={}){
 return new Promise(async(resolve,reject)=>{let w,timer,done=false;function finish(e,r){if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',abort);w?.terminate();e?reject(e):resolve(r);}const abort=()=>finish(signal.reason??Error('cancelled'));
 try{signal.throwIfAborted();signal.addEventListener('abort',abort,{once:true});if(!(input instanceof Blob))throw Error('expected-source-blob');signal.throwIfAborted();w=new Worker('./worker.js');timer=setTimeout(()=>finish(Error('worker-deadline')),90000);w.onmessage=({data:r})=>r?.ok?finish(null,r):finish(Error(r?.error??'worker-error'));w.onerror=()=>finish(Error('worker-crashed'));w.postMessage({phase,input,js:assets[0],wasm:assets[1],fastCapBytes:baseLimit,...extra});}catch(e){finish(e);}});
}
$('setup').onclick=async()=>{busy=true;controller=new AbortController();sync();try{status('Verifying pinned engine files…');assets=await loadAssets(controller.signal);status('Engine ready. Select a sample PDF.');}catch(e){status(String(e.message??e));}finally{busy=false;controller=null;sync();}};
$('file').onchange=()=>{output=null;report=null;sync();};
$('run').onclick=async()=>{const file=$('file').files[0];if(busy||!assets||!file)return;output=null;report=null;const limit=getLimit();if(file.size<5||file.size>limit){status('Input exceeds the '+limit/MiB+' MiB research cap.');return;}
 busy=true;controller=new AbortController();const signal=controller.signal,start=performance.now(),monitor=createMemoryMonitor($('memory'));monitor.start();const deadline=setTimeout(()=>controller?.abort(new DOMException('Research job deadline','AbortError')),300000);sync();
 report={revision:'alpha6-v5101-combined-r1',sourceTransport:'hybrid-size-admission',largeOptIn:$('large').checked,inputCapBytes:limit,profile:$('profile').value,custom:{decisions:[]},device:{deviceMemoryGiB:dm,logicalCores:navigator.hardwareConcurrency??null},source:{bytes:file.size,sha256:null},stages:[],status:'running',selected:'original',outputBytes:file.size,quality:'independent-render-not-run'};
 const run=async(phase,b,label,extra={})=>{monitor.mark(label);status(label);const r=await worker(phase,b,signal,extra);report.stages.push({phase:label,...r.metrics});return r;};
 const inspectRaw=async(b,label)=>JSON.parse(new TextDecoder().decode((await run('inspect',b,label)).result));
 const inspect=async(b,label)=>inspectPdfJson(await inspectRaw(b,label),{large:b.size>16*MiB});
 const encode=(spec,extracted)=>new Promise((resolve,reject)=>{let w,t,done=false;const finish=(e,r)=>{if(done)return;done=true;clearTimeout(t);signal.removeEventListener('abort',abort);w?.terminate();e?reject(e):resolve(r);};const abort=()=>finish(signal.reason??Error('cancelled'));try{signal.throwIfAborted();w=new Worker('./image-worker.js',{type:'module'});signal.addEventListener('abort',abort,{once:true});t=setTimeout(()=>finish(Error('image-deadline')),45000);w.onmessage=({data:r})=>finish(null,r);w.onerror=()=>finish(Error('image-worker-error'));w.postMessage({spec,extracted,guarded:report.profile!=='exact',layered:report.profile==='layered'});}catch(e){finish(e);}});
 try{
  const header=new TextDecoder().decode(await file.slice(0,8).arrayBuffer());if(!header.startsWith('%PDF-'))throw Error('not-pdf');
  report.source.sha256=file.size>baseLimit?await hashBlob(file,{signal}):await hash(await file.arrayBuffer());signal.throwIfAborted();
  const originalJson=await inspectRaw(file,'Inspect original');report.source.encrypted=originalJson.encrypt?.encrypted??null;
  if(report.source.encrypted===true){report.reason='encrypted-original-retained';report.status='complete';status('Encrypted document: original retained.');return;}
  const a=inspectPdfJson(originalJson,{large:file.size>16*MiB});report.source.inventory=a;
  if(a.protectedFeatures.length){report.reason='protected-or-complex-features';}
  else{
   await run('check',file,'Check original structure');
   try{
   const r=await run('compress',file,'Recompress PDF streams (QPDF reference baseline)');
   const candidate=new Blob([r.result],{type:'application/pdf'});
   if(candidate.size>=file.size)report.reason='not-smaller';
   else{
    const b=await inspect(candidate,'Inspect candidate');report.candidateInventory=b;
    if(!sameInventory(a,b))report.reason='inventory-mismatch';
    else{await run('check',candidate,'Check candidate structure');signal.throwIfAborted();output=candidate;report.selected='qpdf-reference-candidate';report.outputBytes=candidate.size;report.outputSha256=candidate.size>baseLimit?await hashBlob(candidate,{signal}):await hash(await candidate.arrayBuffer());report.reason='smaller-structural-candidate';}
   }
   }catch(e){signal.throwIfAborted();report.referenceError=String(e.message??e).slice(0,120);}
   report.reference={selected:report.selected,outputBytes:report.outputBytes,reason:report.reason??report.referenceError??null};
   const selection=eligibleImages(originalJson,{guarded:report.profile!=='exact'}),monos=eligibleMonoImages(originalJson);selection.images=[...monos,...selection.images].slice(0,8);selection.totalMonoEligible=monos.length;selection.totalEligible+=monos.length;selection.deferred=Math.max(0,selection.totalEligible-selection.images.length);report.custom={...selection,images:undefined,decisions:[],limits:{maxImages:8,maxDecodedImageBytes:8*MiB,maxPatchChars:7*MiB}};
   const objects={};let patchBytes=0,header=null;
   const batches=planExtractionBatches(selection.images,{maxImages:dm&&dm>=4?4:2,maxDecodedBytes:(dm&&dm>=4?4:2)*MiB});
   report.custom.extraction={plannedBatches:batches.map(b=>b.map(x=>x.id)),calls:0,fallbacks:0};
   const extract=async ids=>{report.custom.extraction.calls++;return JSON.parse(new TextDecoder().decode((await run('extract',file,'Extract '+ids.length+' image(s)',{objectIds:ids})).result));};
   for(const batch of batches){
    signal.throwIfAborted();let bundle=null;
    try{bundle=await extract(batch.map(x=>x.id));}catch(e){signal.throwIfAborted();report.custom.extraction.fallbacks++;}
    for(const spec of batch){signal.throwIfAborted();try{
     const data=bundle?.qpdf?.[1]?.[spec.id];
     // Transfer just the current image to its fresh worker, not the entire batch.
     const extracted=data?{qpdf:[bundle.qpdf[0],{[spec.id]:data}]}:await extract([spec.id]);
     if(data)delete bundle.qpdf[1][spec.id];
     monitor.mark('CUPE image '+spec.id);status('CUPE image '+spec.id);const r=await encode(spec,extracted);
     if(!r.ok){report.custom.decisions.push({id:spec.id,selected:'original',reason:r.error});continue;}
     if(r.object){
      const cost=JSON.stringify(r.object).length;if(patchBytes+cost>7*MiB){report.custom.decisions.push({id:spec.id,selected:'original',reason:'patch-budget'});continue;}objects[spec.id]=r.object;patchBytes+=cost;header=r.header;
     }
     report.custom.decisions.push(r.decision);
    }catch(e){signal.throwIfAborted();report.custom.decisions.push({id:spec.id,selected:'original',reason:String(e.message??e).slice(0,120)});}
    }
    bundle=null;
   }
   if(header&&Object.keys(objects).length){try{
     const result=await run('patch',file,'Write CUPE candidate',{patch:JSON.stringify(makePatch(header,objects))}),custom=new Blob([result.result],{type:'application/pdf'});
     report.custom.candidateBytes=custom.size;
     // Keep the standalone image candidate and additionally test structural
     // recompression after patching. Object IDs are never reused across rewrites.
     let combined=null;
     try{
      const inv=await inspect(custom,'Inspect patched intermediate');
      if(!sameCustomInventory(a,inv))throw Error('patched-inventory-mismatch');
      await run('check',custom,'Check patched intermediate');
      const rr=await run('compress',custom,'QPDF after CUPE patch');
      const cb=new Blob([rr.result],{type:'application/pdf'});
      const ci=await inspect(cb,'Inspect combined candidate');
      if(!sameCustomInventory(a,ci))throw Error('combined-inventory-mismatch');
      await run('check',cb,'Check combined structure');
      combined=cb;report.custom.combinedBytes=cb.size;
     }catch(e){signal.throwIfAborted();report.custom.combinedError=String(e.message??e).slice(0,120);}
     if(combined&&combined.size<custom.size&&combined.size<(output?.size??file.size)){
      output=combined;report.selected='cupe-then-qpdf-candidate';report.outputBytes=combined.size;report.outputSha256=await hashBlob(combined,{signal});report.reason='smaller-structural-candidate';report.custom.combinedSelected=true;
     }
     if(custom.size<(output?.size??file.size)){
      const b=await inspect(custom,'Inspect CUPE candidate');if(!sameCustomInventory(a,b))report.custom.reason='inventory-mismatch';
      else{await run('check',custom,'Check CUPE structure');output=custom;report.selected='cupe-embedded-candidate';report.outputBytes=custom.size;report.outputSha256=custom.size>baseLimit?await hashBlob(custom,{signal}):await hash(await custom.arrayBuffer());report.candidateInventory=b;report.reason='smaller-structural-candidate';report.custom.reason='selected';}
     }else report.custom.reason='reference-or-original-smaller';
    }catch(e){signal.throwIfAborted();report.custom.reason=String(e.message??e).slice(0,120);}
   }else report.custom.reason='no-image-replacement';
  }
  report.status='complete';report.reason??='original-retained';status(report.selected==='original'?'Original retained: '+report.reason:'Smaller candidate: '+report.outputBytes+' bytes. Independent visual verification still required.');
 }catch(e){output=null;report.selected='original';report.outputBytes=file.size;report.reason=String(e.message??e).slice(0,180);report.status=signal.aborted?'cancelled':/^(inspection-budget:|object-or-page-budget|graph-budget)/.test(report.reason)?'retained-budget':'failed';status(report.status+': '+report.reason+' — original retained.');}
 finally{clearTimeout(deadline);report.wallMs=performance.now()-start;report.memory=monitor.stop();busy=false;controller=null;$('result').textContent=JSON.stringify({status:report.status,selected:report.selected,reason:report.reason,sourceBytes:report.source.bytes,outputBytes:report.outputBytes,pages:report.source.inventory?.pageCount??null,filters:report.source.inventory?.filters??null,wallMs:Math.round(report.wallMs)},null,2);sync();}
};
$('cancel').onclick=()=>controller?.abort();$('pdf').onclick=()=>output&&save(output,'cupe-v5101-general-candidate.pdf');$('report').onclick=()=>report&&save(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'cupe-v5101-general-real-'+Date.now()+'.json');
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});sync();
