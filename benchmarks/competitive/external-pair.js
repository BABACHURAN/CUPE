import {makeFixture} from "./fixtures.js";
import {sha256,summarize,scoreInk} from "./runner.js";
import {doxaSauvola,DOXA_REVISION} from "./doxa-adapter.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling} from "../../src/image/sauvola.js";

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
  warmups=2,runs=10,cooperative=true,revision=null,onEvent=()=>{},
  signal=new AbortController().signal
}={}){
  if(!Number.isSafeInteger(warmups)||warmups<0||warmups>20||
     !Number.isSafeInteger(runs)||runs<1||runs>100||typeof cooperative!=="boolean")
    throw new RangeError("Invalid run configuration");
  signal.throwIfAborted();
  const startedUtc=new Date().toISOString();
  const {pixels,mask,...meta}=makeFixture(fixture);
  if(meta.width<31||meta.height<31)throw new RangeError("Doxa requires dimensions >=31");
  const report={schemaVersion:1,revision,doxaRevision:DOXA_REVISION,startedUtc,
    fixture:{...meta,inputSha256:await sha256(pixels),maskSha256:mask?await sha256(mask):null},
    parameters:{radius:15,k:.2,R:128,budgetBytes:64*1024*1024},
    warmups,runs,cooperative,rounds:[],summary:null,complete:false,
    note:"Timed from caller-owned grayscale to caller-owned binary output, including allocations, copies and cleanup. CUPE runtime construction is outside timing; Doxa initialization of WASM module is outside timing. Doxa call-only time is diagnostic, not comparable with CUPE total. No physical RAM measurement."};
  for(let n=0;n<warmups+runs;n++){
    signal.throwIfAborted();
    const phase=n<warmups?"warmup":"measured",index=phase==="warmup"?n:n-warmups;
    const order=n%2?["doxa","cupe"]:["cupe","doxa"];
    const row={phase,index,order,samples:{},parity:null};
    let first=null;
    for(const engine of order){
      signal.throwIfAborted();
      onEvent({phase,index,engine});
      try{
        let output,sample;
        if(engine==="cupe"){
          const runtime=createRuntime({budgetBytes:report.parameters.budgetBytes});
          const opts=cooperative?report.parameters:{...report.parameters,yieldRows:meta.height};
          const t=performance.now();
          const result=await runtime.run(ctx=>sauvolaRolling(pixels,meta.width,meta.height,ctx,opts),{signal});
          sample={status:"ok",ms:performance.now()-t,trackedBytes:result.peakTrackedBytes};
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
  }
  const measured=report.rounds.filter(r=>r.phase==="measured");
  const parity=measured.filter(r=>r.parity!==null);
  report.summary={engines:Object.fromEntries(["cupe","doxa"].map(e=>[e,summarize(measured.map(r=>r.samples[e]))])),
    comparedRounds:parity.length,comparedPixels:parity.reduce((s,r)=>s+r.parity.comparedPixels,0),
    mismatchedPixels:parity.length?parity.reduce((s,r)=>s+r.parity.mismatchedPixels,0):null,
    borderMismatches:parity.length?parity.reduce((s,r)=>s+r.parity.border,0):null,
    interiorMismatches:parity.length?parity.reduce((s,r)=>s+r.parity.interior,0):null};
  report.complete=report.rounds.every(r=>Object.values(r.samples).every(s=>s.status==="ok")&&r.parity?.mismatchedPixels===0);
  report.finishedUtc=new Date().toISOString();
  return report;
}
