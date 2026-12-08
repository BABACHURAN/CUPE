import {inspectPdfJson,sameInventory} from '../../src/pdf/v5/inspect.js';
import {createMemoryMonitor} from '../codec-suite-v34/memory.js';
import {samples} from './samples.js';
const $=id=>document.getElementById(id),MiB=1048576,dm=Number(navigator.deviceMemory)||null,limit=(dm&&dm>=4?16:8)*MiB;
const assetBase='https://raw.githubusercontent.com/BABACHURAN/chirags-toolbox/5624c662bf3d7289bf19c4ed0b282301d2525ed2/assets/';
const specs=[['qpdf.js','c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884',65536],['qpdf.wasm','69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd',2*MiB]];
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
let assets=null,busy=false,controller=null,output=null,report=null;
const status=s=>$('status').textContent=s;
function sync(){$('setup').disabled=busy||!!assets;$('run').disabled=busy||!assets||!$('file').files.length;$('file').disabled=busy;$('cancel').disabled=!busy;$('pdf').disabled=busy||!output;$('report').disabled=busy||!report;}
function save(b,n){const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
$('device').textContent='Device-memory hint: '+(dm??'unknown')+' GiB · input cap '+limit/MiB+' MiB · source file and engine stay on device during processing.';
for(const s of samples){const li=document.createElement('li'),a=document.createElement('a');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=s.name;li.append(a,document.createTextNode(' — '+s.size+' · '+s.kind));$('samples').append(li);}
async function loadAssets(signal){
 const cache=await caches.open('cupe-real-v5-qpdf-pinned-1'),loaded=[];
 for(const [name,expected,max] of specs){signal.throwIfAborted();const url=assetBase+name;let r=await cache.match(url),b;
  if(r){b=await r.arrayBuffer();if(b.byteLength>max||await hash(b)!==expected){await cache.delete(url);b=null;}}
  if(!b){r=await fetch(url,{signal,cache:'no-store'});if(!r.ok)throw Error('engine-download-'+name);b=await r.arrayBuffer();if(b.byteLength>max||await hash(b)!==expected)throw Error('engine-hash-'+name);await cache.put(url,new Response(b));}
  loaded.push(b);
 }return loaded;
}
function worker(phase,input,signal){
 return new Promise(async(resolve,reject)=>{let w,timer,done=false;function finish(e,r){if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',abort);w?.terminate();e?reject(e):resolve(r);}const abort=()=>finish(signal.reason??Error('cancelled'));
 try{signal.throwIfAborted();signal.addEventListener('abort',abort,{once:true});const b=await input.arrayBuffer();signal.throwIfAborted();w=new Worker('./worker.js');timer=setTimeout(()=>finish(Error('worker-deadline')),90000);w.onmessage=({data:r})=>r?.ok?finish(null,r):finish(Error(r?.error??'worker-error'));w.onerror=()=>finish(Error('worker-crashed'));w.postMessage({phase,input:b,js:assets[0],wasm:assets[1]},[b]);}catch(e){finish(e);}});
}
$('setup').onclick=async()=>{busy=true;controller=new AbortController();sync();try{status('Verifying pinned engine files…');assets=await loadAssets(controller.signal);status('Engine ready. Select a sample PDF.');}catch(e){status(String(e.message??e));}finally{busy=false;controller=null;sync();}};
$('file').onchange=()=>{output=null;report=null;sync();};
$('run').onclick=async()=>{const file=$('file').files[0];if(busy||!assets||!file)return;output=null;report=null;if(file.size<5||file.size>limit){status('Input exceeds the '+limit/MiB+' MiB research cap.');return;}
 busy=true;controller=new AbortController();const signal=controller.signal,start=performance.now(),monitor=createMemoryMonitor($('memory'));monitor.start();sync();
 report={revision:'alpha6-v5-real-pdf-build1',device:{deviceMemoryGiB:dm,logicalCores:navigator.hardwareConcurrency??null},source:{bytes:file.size,sha256:null},stages:[],status:'running',selected:'original',outputBytes:file.size,quality:'independent-render-not-run'};
 const run=async(phase,b,label)=>{monitor.mark(label);status(label);const r=await worker(phase,b,signal);report.stages.push({phase:label,...r.metrics});return r;};
 const inspect=async(b,label)=>inspectPdfJson(JSON.parse(new TextDecoder().decode((await run('inspect',b,label)).result)));
 try{
  const header=new TextDecoder().decode(await file.slice(0,8).arrayBuffer());if(!header.startsWith('%PDF-'))throw Error('not-pdf');
  report.source.sha256=await hash(await file.arrayBuffer());signal.throwIfAborted();
  const a=await inspect(file,'Inspect original');report.source.inventory=a;
  if(a.protectedFeatures.length){report.reason='protected-or-complex-features';}
  else{
   await run('check',file,'Check original structure');
   const r=await run('compress',file,'Recompress PDF streams (QPDF reference baseline)');
   const candidate=new Blob([r.result],{type:'application/pdf'});
   if(candidate.size>=file.size)report.reason='not-smaller';
   else{
    const b=await inspect(candidate,'Inspect candidate');report.candidateInventory=b;
    if(!sameInventory(a,b))report.reason='inventory-mismatch';
    else{await run('check',candidate,'Check candidate structure');signal.throwIfAborted();output=candidate;report.selected='qpdf-reference-candidate';report.outputBytes=candidate.size;report.outputSha256=await hash(await candidate.arrayBuffer());report.reason='smaller-structural-candidate';}
   }
  }
  report.status='complete';status(report.selected==='original'?'Original retained: '+report.reason:'Smaller candidate: '+report.outputBytes+' bytes. Independent visual verification still required.');
 }catch(e){output=null;report.selected='original';report.outputBytes=file.size;report.status=signal.aborted?'cancelled':'failed';report.reason=String(e.message??e).slice(0,180);status(report.status+': '+report.reason+' — original retained.');}
 finally{report.wallMs=performance.now()-start;report.memory=monitor.stop();busy=false;controller=null;$('result').textContent=JSON.stringify({status:report.status,selected:report.selected,reason:report.reason,sourceBytes:report.source.bytes,outputBytes:report.outputBytes,pages:report.source.inventory?.pageCount??null,filters:report.source.inventory?.filters??null,wallMs:Math.round(report.wallMs)},null,2);sync();}
};
$('cancel').onclick=()=>controller?.abort();$('pdf').onclick=()=>output&&save(output,'cupe-v5-candidate.pdf');$('report').onclick=()=>report&&save(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'cupe-v5-real-'+Date.now()+'.json');
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});sync();
