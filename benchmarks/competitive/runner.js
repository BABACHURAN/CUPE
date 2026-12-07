import {makeFixture} from "./fixtures.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling,sauvolaBanded} from "../../src/image/sauvola.js";

const engines={rolling:sauvolaRolling,banded:sauvolaBanded};
const MIB=1024*1024;
const quantile=(sorted,p)=>{
  const i=(sorted.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
  return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);
};
export function summarize(samples){
  const values=samples.filter(s=>s.status==="ok").map(s=>s.ms).sort((a,b)=>a-b);
  if(!values.length)return {completed:0,failed:samples.length,medianMs:null,iqrMs:null};
  return {completed:values.length,failed:samples.length-values.length,
    medianMs:quantile(values,.5),iqrMs:quantile(values,.75)-quantile(values,.25)};
}
export async function sha256(bytes){
  const digest=await globalThis.crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
export function comparePixels(a,b){
  if(a.length!==b.length)throw new RangeError("Output length mismatch");
  let mismatchedPixels=0;
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])mismatchedPixels++;
  return {comparedPixels:a.length,mismatchedPixels};
}
export function scoreInk(output,mask){
  if(output.length!==mask.length)throw new RangeError("Mask length mismatch");
  let tp=0,fp=0,fn=0,tn=0;
  for(let i=0;i<output.length;i++){
    if(output[i]!==0&&output[i]!==255)throw new RangeError("Nonbinary output");
    if(mask[i]!==0&&mask[i]!==1)throw new RangeError("Invalid ink mask");
    if(output[i]===0){if(mask[i])tp++;else fp++;}
    else {if(mask[i])fn++;else tn++;}
  }
  return {tp,fp,fn,tn,precision:tp+fp?tp/(tp+fp):null,
    recall:tp+fn?tp/(tp+fn):null,f1:2*tp+fp+fn?2*tp/(2*tp+fp+fn):null};
}
// Built-in baseline only. Generation, hashing, scoring, parity and runtime construction
// are outside timed sections. Cooperative yields and runtime.run are included.
export async function runBenchmark({
  fixture={kind:"document",width:1000,height:1000,seed:12345,withMask:true},
  warmups=2,runs=10,budgetBytes=64*MIB,radius=15,k=.2,R=128,
  signal=new AbortController().signal,onEvent=()=>{},revision=null
}={}){
  if(!Number.isSafeInteger(warmups)||warmups<0||warmups>20||
     !Number.isSafeInteger(runs)||runs<1||runs>100||
     !Number.isSafeInteger(budgetBytes)||budgetBytes<1||
     !Number.isSafeInteger(radius)||radius<0||radius>65535||
     !Number.isFinite(k)||k<0||k>1||!Number.isFinite(R)||R<=0)
    throw new RangeError("Invalid benchmark configuration");
  signal.throwIfAborted();
  const startedUtc=new Date().toISOString();
  const {pixels,mask,...meta}=makeFixture(fixture);
  const inputSha256=await sha256(pixels);
  const maskSha256=mask?await sha256(mask):null;
  const report={schemaVersion:1,build:2,revision,startedUtc,fixture:{...meta,inputSha256,maskSha256,
    inputBytes:pixels.byteLength,maskBytes:mask?.byteLength??0},parameters:{radius,k,R,budgetBytes},
    warmups,runs,scheduling:{rolling:"time-based 32ms; check every 16 rows",banded:"yield between bands"},
    environment:{runtime:typeof process==="object"&&process.versions?.node?"node":"browser",
      node:typeof process==="object"?process.versions?.node??null:null,
      userAgent:globalThis.navigator?.userAgent??null,
      hardwareConcurrency:globalThis.navigator?.hardwareConcurrency??null},
    rounds:[],summary:null,complete:false,
    note:"Warm kernel comparison, not end-to-end or cold-start. Tracked bytes exclude input, mask, comparison output and native/GC overhead. No browser RAM measurements."};
  for(let n=0;n<warmups+runs;n++){
    signal.throwIfAborted();
    const phase=n<warmups?"warmup":"measured";
    const index=phase==="warmup"?n:n-warmups;
    const order=n%2?["banded","rolling"]:["rolling","banded"];
    const round={phase,index,order,samples:{},parity:null};
    let first=null;
    for(const mode of order){
      signal.throwIfAborted();
      onEvent({phase,index,mode});
      try{
        const runtime=createRuntime({budgetBytes});
        const start=performance.now();
        const result=await runtime.run(ctx=>engines[mode](pixels,meta.width,meta.height,ctx,{radius,k,R,budgetBytes}),{signal});
        const ms=performance.now()-start;
        const output=result.output;
        if(output.length!==pixels.length)throw new RangeError("Invalid engine output size");
        const sample={status:"ok",ms,trackedBytes:result.peakTrackedBytes};
        if(phase==="measured"&&mask)sample.ink=scoreInk(output,mask);
        if(first)round.parity=comparePixels(first,output);else first=output;
        round.samples[mode]=sample;
      }catch(error){
        if(signal.aborted)throw signal.reason;
        round.samples[mode]={status:"error",name:error.name??"Error",message:String(error.message??error)};
      }
    }
    first=null;
    report.rounds.push(round);
  }
  const measured=report.rounds.filter(r=>r.phase==="measured");
  const parity=measured.filter(r=>r.parity!==null);
  report.summary={engines:Object.fromEntries(Object.keys(engines).map(mode=>[mode,summarize(measured.map(r=>r.samples[mode]))])),
    comparedRounds:parity.length,comparedPixels:parity.reduce((s,r)=>s+r.parity.comparedPixels,0),
    mismatchedPixels:parity.length?parity.reduce((s,r)=>s+r.parity.mismatchedPixels,0):null};
  report.complete=report.rounds.every(r=>Object.values(r.samples).every(s=>s.status==="ok")&&r.parity?.mismatchedPixels===0);
  report.finishedUtc=new Date().toISOString();
  return report;
}
