import {makeFixture} from '../competitive/fixtures.js';
import {createRuntime} from '../../src/core/runtime.js';
import {optimizedPipeline,configs} from '../competitive/build51-runner.js';
import {writePackedPdf} from './writer.js';
import './toolbox-pdf-lib.js';
const lib=globalThis.PDFLib;
let pages=null,mode=null,busy=false;
const sleep=ms=>new Promise(r=>setTimeout(r,Math.max(0,ms)));
const send=(status,extra={})=>self.postMessage({status,...extra});
async function baseline(pages){
 const doc=await lib.PDFDocument.create();
 for(const {png,w,h,dpi} of pages){const im=await doc.embedPng(await png.arrayBuffer()),pw=w*72/dpi,ph=h*72/dpi;doc.addPage([pw,ph]).drawImage(im,{x:0,y:0,width:pw,height:ph});}
 return new Blob([await doc.save()],{type:'application/pdf'});
}
self.onmessage=async({data})=>{
 if(busy)return;
 busy=true;
 try{
 if(data.action==='prepare'){
  if(pages||!lib||!['baseline','packed'].includes(data.mode))throw Error('Invalid preparation');
  mode=data.mode;const w=3072,h=4080,budgetBytes=67108864;
  send('Preparing identical P32 fixture');
  const {pixels}=makeFixture({width:w,height:h,kind:'shadowed',seed:42});
  const r=await createRuntime({budgetBytes}).run(ctx=>optimizedPipeline(pixels,w,h,ctx,{radius:15,k:.2,R:128,budgetBytes,...configs['5.1-P32']}));
  pages=[{w,h,dpi:300,png:r.output.blob}];send('Prepared. Start ADB sampler, then Start session.',{ready:true});
 }else if(data.action==='start'){
  if(!pages)throw Error('Prepare first');
  const periodMs=3000,operations=30,idleMs=30000,recoveryMs=30000;
  const report={revision:'alpha5-build1-ram1',mode,fixture:{width:3072,height:4080,kind:'shadowed',seed:42,dpi:300,count:1,pngBytes:pages[0].png.size},environment:{userAgent:navigator.userAgent,deviceMemoryGiB:navigator.deviceMemory??null,hardwareConcurrency:navigator.hardwareConcurrency??null},periodMs,operations,idleMs,recoveryMs,phases:{},samples:[],complete:false,note:'Fixed cadence, same workload per engine. PDF Blob fully read into ArrayBuffer each operation and discarded. No pixel verifier or forced GC during session. ADB PSS is separate; sampled peak is not true peak. Timestamps are phone wall clock Unix ms.'};
  report.phases.idleStartMs=Date.now();send('Idle baseline · 30 s');await sleep(idleMs);
  report.phases.activeStartMs=Date.now();const start=performance.now();
  for(let i=0;i<operations;i++){
   const target=start+i*periodMs;await sleep(target-performance.now());
   const t=performance.now(),wall=Date.now();
   const out=await(mode==='baseline'?baseline(pages):writePackedPdf(pages));
   const blobMs=performance.now()-t;
   const bytes=new Uint8Array(await out.arrayBuffer());const totalMs=performance.now()-t;
   if(bytes.length!==out.size||bytes[0]!==37||bytes[1]!==80||bytes[2]!==68||bytes[3]!==70)throw Error('Invalid materialized PDF');
   report.samples.push({index:i,startMs:wall,endMs:Date.now(),blobMs,totalMs,bytes:bytes.length,startLagMs:t-target,deadlineMiss:t+totalMs>target+periodMs});
   send('Active · '+(i+1)+' / '+operations,{progress:(i+1)/operations});
  }
  await sleep(start+operations*periodMs-performance.now());
  report.phases.activeEndMs=Date.now();send('Recovery · 30 s');await sleep(recoveryMs);
  report.phases.recoveryEndMs=Date.now();report.complete=true;report.deadlineMisses=report.samples.filter(x=>x.deadlineMiss).length;
  send('Completed. Export JSON.',{report});
 }else throw Error('Unknown action');
 }catch(e){send('Failed',{error:String(e?.stack??e)});}
 finally{busy=false;}
};
