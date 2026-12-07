// Diagnostic-only runner. Frozen kernels remain byte-for-byte unchanged.
import {makeFixture} from "./fixtures.js";
import {sha256,comparePixels,scoreInk} from "./runner.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling as build4a} from "./build4a-frozen-sauvola.js";
import {sauvolaRolling as build21} from "./build21-frozen-sauvola.js";
import {sauvolaRolling as build4b} from "../../src/image/sauvola.js";
import {sauvolaRolling as build3} from "./build3-frozen-sauvola.js";

const engines={build4a,build21,build4b,build3};
const names=Object.keys(engines);
export const BLOBS={build4a:"cd243092f95c59c65e2abba01eaff81159f10582",build21:"483197aab075424dea23d77de6bc23f953b88145",build4b:"1521947a301153fd7a672125be3fa86bb9f4b472",build3:"d7a6d6a089abc9eec1d6f4a83caf14e186075bd3"};
// Four-treatment Williams design: every engine occupies each position once,
// and every ordered adjacent pair occurs once per four-round block.
export const ORDERS=[[0,1,3,2],[1,2,0,3],[2,3,1,0],[3,0,2,1]].map(row=>row.map(i=>names[i]));
export function stats(values){
 if(!values.length)return null;
 const v=[...values].sort((a,b)=>a-b),q=p=>{const i=(v.length-1)*p,l=Math.floor(i);return v[l]+(v[Math.ceil(i)]-v[l])*(i-l);};
 return {median:q(.5),iqr:q(.75)-q(.25),min:v[0],max:v.at(-1),count:v.length};
}
// Instrumented mode ONLY: measure timer scheduling-to-callback wall time.
// It includes event-loop delay, not just timer overhead. Subtraction does NOT
// isolate CPU time. Wrapper can perturb optimization; do not rank engines by it.
async function runOne(name,pixels,w,h,params,mode,signal){
 const runtime=createRuntime({budgetBytes:params.budgetBytes});
 const opts=mode==="no-yield"?{...params,yieldRows:h}:params;
 let yieldCount=0,yieldWaitMs=0;
 const original=globalThis.setTimeout;
 if(mode==="instrumented"){
  globalThis.setTimeout=function(callback,delay,...args){
   if(typeof callback!=="function"||delay!==0)return original.call(globalThis,callback,delay,...args);
   const queued=performance.now();yieldCount++;
   return original.call(globalThis,function(...received){
    yieldWaitMs+=performance.now()-queued;return callback.apply(this,received);
   },delay,...args);
  };
 }
 try{
  const t=performance.now();
  const result=await runtime.run(ctx=>engines[name](pixels,w,h,ctx,opts),{signal});
  const ms=performance.now()-t;
  return {output:result.output,sample:{ms,trackedBytes:result.peakTrackedBytes,
   ...(mode==="instrumented"?{yieldCount,yieldWaitMs,wallMinusWaitMs:ms-yieldWaitMs}:{})}};
 }finally{if(mode==="instrumented")globalThis.setTimeout=original;}
}
export async function runDiagnostic({width=1000,height=1000,mode="cooperative",offset=0,warmups=8,runs=16,
 onEvent=()=>{},signal=new AbortController().signal}={}){
 if(!["cooperative","no-yield","instrumented"].includes(mode)||
 ![0,1,2,3].includes(offset)||![4,8,12].includes(warmups)||![4,16,24].includes(runs)||
 ![[1000,1000],[1500,2000],[3072,4080]].some(([w,h])=>width===w&&height===h))throw RangeError("Invalid diagnostic settings");
 const startedUtc=new Date().toISOString();
 const {pixels,mask,...fixture}=makeFixture({kind:"shadowed",width,height,seed:42,withMask:true});
 const params={radius:15,k:.2,R:128,budgetBytes:64*1024*1024};
 const report={schemaVersion:1,revision:"CBS-build4b-1",startedUtc,mode,offset,warmups,runs,
  engineBlobs:BLOBS,fixture:{...fixture,inputSha256:await sha256(pixels),maskSha256:await sha256(mask)},
  parameters:params,orders:ORDERS,rounds:[],complete:false,
  note:"One worker per session. Frozen predecessors and Build 4B candidate. Full order balance every four rounds. Timings include runtime, allocation and scheduling; exclude fixture, scoring and comparisons. Instrumented timer delay is not CPU time. No physical RAM or JIT trace."};
 const expectedBytes=pixels.length+16*width;
 try{
  for(let i=0;i<warmups+runs;i++){
   signal.throwIfAborted();
   const phase=i<warmups?"warmup":"measured",index=phase==="warmup"?i:i-warmups;
   const order=ORDERS[(i+offset)%4],row={phase,index,order,samples:{},parity:[]};report.rounds.push(row);
   let first=null;
   for(const engine of order){
    signal.throwIfAborted();onEvent({phase,index,engine,completed:i*4+Object.keys(row.samples).length,total:(warmups+runs)*4});
    const {output,sample}=await runOne(engine,pixels,width,height,params,mode,signal);
    if(output.length!==pixels.length||sample.trackedBytes!==expectedBytes||!Number.isFinite(sample.ms)||sample.ms<=0)throw Error("Invalid output, allocation or timer");
    row.samples[engine]=sample;
    if(phase==="measured")sample.ink=scoreInk(output,mask);
    if(first){
     const p=comparePixels(first,output);row.parity.push({a:order[0],b:engine,...p});
     if(p.mismatchedPixels)throw Error("Exact parity failure: "+engine);
    }else first=output;
   }
  }
  report.complete=true;
 }catch(e){if(signal.aborted)throw signal.reason;report.error=String(e?.message??e);}
 const m=report.rounds.filter(r=>r.phase==="measured"&&Object.keys(r.samples).length===4&&r.parity.length===3&&r.parity.every(p=>p.mismatchedPixels===0));
 const ratios=(a,b)=>stats(m.map(r=>r.samples[a].ms/r.samples[b].ms));
 report.summary={measuredComplete:m.length,engines:Object.fromEntries(names.map(n=>[n,{ms:stats(m.map(r=>r.samples[n].ms)),
  byPosition:[0,1,2,3].map(pos=>stats(m.filter(r=>r.order[pos]===n).map(r=>r.samples[n].ms))),
  ...(mode==="instrumented"?{yieldCount:stats(m.map(r=>r.samples[n].yieldCount)),yieldWaitMs:stats(m.map(r=>r.samples[n].yieldWaitMs)),wallMinusWaitMs:stats(m.map(r=>r.samples[n].wallMinusWaitMs))}:{})}])),
  pairedRatios:{build4aOverBuild21:ratios("build4a","build21"),build4aOverBuild3:ratios("build4a","build3"),build21OverBuild3:ratios("build21","build3"),build21OverBuild4b:ratios("build21","build4b"),build3OverBuild4b:ratios("build3","build4b"),build4aOverBuild4b:ratios("build4a","build4b")},
  comparedPixels:report.rounds.filter(r=>r.phase==="measured").flatMap(r=>r.parity).reduce((s,p)=>s+p.comparedPixels,0),
  mismatchedPixels:report.rounds.filter(r=>r.phase==="measured").flatMap(r=>r.parity).reduce((s,p)=>s+p.mismatchedPixels,0)};
 report.finishedUtc=new Date().toISOString();return report;
}
