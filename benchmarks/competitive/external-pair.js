import {makeFixture} from "./fixtures.js";
import {sha256,summarize,scoreInk} from "./runner.js";
import {doxaSauvola,DOXA_REVISION} from "./doxa-adapter.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling} from "../../src/image/sauvola.js";
import {sauvolaRolling as alpha3} from "./alpha3-frozen-sauvola.js";
import {toolboxBW,TOOLBOX_SOURCE_BLOB} from "./toolbox-adapter.js";

export function compareExternal(a,b,width,height,radius=15){
  if(a.length!==width*height||b.length!==a.length)throw new RangeError("Output dimensions differ");
  let border=0,interior=0;
  for(let i=0;i<a.length;i++){
    if((a[i]!==0&&a[i]!==255)||(b[i]!==0&&b[i]!==255))throw new Error("Nonbinary output");
    if(a[i]!==b[i]){
      const x=i%width,y=Math.floor(i/width);
      if(x<radius||y<radius||x>=width-radius||y>=height-radius)border++;else interior++;
    }
  }
  return {comparedPixels:a.length,mismatchedPixels:border+interior,border,interior};
}

// Each configuration runs two engines on the same bytes, alternating order.
// The synchronous variant is an experimental scheduling control, not the production default.
export async function runExternalPair(module,{
  fixture={kind:"shadowed",width:1000,height:1000,seed:42,withMask:true},
  warmups=2,runs=16,cooperative=true,baseline="doxa",revision=null,onEvent=()=>{},
  signal=new AbortController().signal
}={}){
  if(!["alpha3","doxa","toolbox"].includes(baseline)||!Number.isSafeInteger(warmups)||warmups<0||warmups>20||
     !Number.isSafeInteger(runs)||runs<1||runs>100||typeof cooperative!=="boolean")
    throw new RangeError("Invalid run configuration");
  signal.throwIfAborted();
  const startedUtc=new Date().toISOString();
  const {pixels,mask,...meta}=makeFixture(fixture);
  if(meta.width<31||meta.height<31)throw new RangeError("Doxa requires dimensions >=31");
  const report={schemaVersion:3,revision,baseline,exactExpected:baseline!=="toolbox",toolboxSourceBlob:baseline==="toolbox"?TOOLBOX_SOURCE_BLOB:null,doxaRevision:DOXA_REVISION,startedUtc,
    fixture:{...meta,inputSha256:await sha256(pixels),maskSha256:mask?await sha256(mask):null},
    parameters:{radius:15,k:.2,R:128,budgetBytes:64*1024*1024},
    toolboxParameters:baseline==="toolbox"?{radius:Math.max(16,Math.min(90,Math.round(Math.min(meta.width,meta.height)/22))),k:.18,R:128,flatPaperCorrection:true}:null,
    warmups,runs,cooperative,rounds:[],summary:null,complete:false,
    note:"Timed from caller-owned grayscale to caller-owned binary output, including allocations, copies and cleanup. CUPE runtime construction is outside timing; Doxa initialization of WASM module is outside timing. Doxa call-only time is diagnostic, not comparable with CUPE total. Toolbox native adaptiveBW includes gray-to-RGBA adaptation and binary extraction; different parameters and flat-paper correction. Pixel differences are diagnostic, not failures, for Toolbox only. No physical RAM measurement."};
  for(let n=0;n<warmups+runs;n++){
    signal.throwIfAborted();
    const phase=n<warmups?"warmup":"measured",index=phase==="warmup"?n:n-warmups;
    const order=n%2?["cupe",baseline]:[baseline,"cupe"];
    const row={phase,index,order,samples:{},parity:null};
    let first=null;
    for(const engine of order){
      signal.throwIfAborted();
      onEvent({phase,index,engine});
      try{
        let output,sample;
        if(engine==="cupe"||engine==="alpha3"){
          const runtime=createRuntime({budgetBytes:report.parameters.budgetBytes});
          const opts=cooperative?report.parameters:{...report.parameters,yieldRows:meta.height};
          const t=performance.now();
          const result=await runtime.run(ctx=>(engine==="alpha3"?alpha3:sauvolaRolling)(pixels,meta.width,meta.height,ctx,opts),{signal});
          sample={status:"ok",ms:performance.now()-t,trackedBytes:result.peakTrackedBytes};
          output=result.output;
        }else if(engine==="toolbox"){
          const t=performance.now();
          const result=toolboxBW(pixels,meta.width,meta.height);
          sample={status:"ok",ms:performance.now()-t,kernelMs:result.kernelMs,estimatedArrayBytes:result.estimatedArrayBytes};
          output=result.output;
        }else{
          const t=performance.now();
          const result=doxaSauvola(module,pixels,meta.width,meta.height,report.parameters);
          sample={status:"ok",ms:performance.now()-t,callMs:result.callMs,wasmHeapBytes:result.wasmHeapBytes};
          output=result.output;
        }
        if(output.length!==pixels.length)throw Error("Output length mismatch");
        if(mask&&phase==="measured")sample.ink=scoreInk(output,mask);
        if(first)row.parity=compareExternal(first,output,meta.width,meta.height);else first=output;
        row.samples[engine]=sample;
      }catch(e){
        if(signal.aborted)throw signal.reason;
        row.samples[engine]={status:"error",name:e.name??"Error",message:String(e.message??e)};
      }
    }
    first=null;
    report.rounds.push(row);
    if((report.exactExpected&&row.parity?.mismatchedPixels!==0)||Object.values(row.samples).some(s=>s.status!=="ok"))break;
  }
  const measured=report.rounds.filter(r=>r.phase==="measured");
  const parity=measured.filter(r=>r.parity!==null);
  report.summary={engines:Object.fromEntries(["cupe",baseline].map(e=>[e,summarize(measured.map(r=>r.samples[e]))])),
    comparedRounds:parity.length,comparedPixels:parity.reduce((s,r)=>s+r.parity.comparedPixels,0),
    mismatchedPixels:parity.length?parity.reduce((s,r)=>s+r.parity.mismatchedPixels,0):null,
    borderMismatches:parity.length?parity.reduce((s,r)=>s+r.parity.border,0):null,
    interiorMismatches:parity.length?parity.reduce((s,r)=>s+r.parity.interior,0):null};
  const stats=values=>{if(!values.length)return null;const v=[...values].sort((a,b)=>a-b),q=p=>{const i=(v.length-1)*p,l=Math.floor(i);return v[l]+(v[Math.ceil(i)]-v[l])*(i-l);};return {median:q(.5),best:v[0],min:v[0],max:v.at(-1),iqr:q(.75)-q(.25),count:v.length};};
  report.summary.timings=Object.fromEntries(["cupe",baseline].map(e=>[e,stats(measured.filter(r=>r.samples[e]?.status==="ok").map(r=>r.samples[e].ms))]));
  report.summary.pairedBaselineOverGuarded=stats(measured.filter(r=>r.parity&&(!report.exactExpected||r.parity.mismatchedPixels===0)&&r.samples[baseline]?.status==="ok"&&r.samples.cupe?.status==="ok").map(r=>r.samples[baseline].ms/r.samples.cupe.ms));
  report.complete=report.rounds.length===warmups+runs&&report.rounds.every(r=>Object.values(r.samples).every(s=>s.status==="ok")&&r.parity!==null&&(!report.exactExpected||r.parity.mismatchedPixels===0));
  report.finishedUtc=new Date().toISOString();
  return report;
}
