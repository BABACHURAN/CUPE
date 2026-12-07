import {makeFixture} from "./fixtures.js";
import {sha256,comparePixels} from "./runner.js";
import {createRuntime} from "../../src/core/runtime.js";
import {pipeline,unpackPng,stats,params} from "./build4ce-runner.js";
import {sauvolaPngBlocks,planBlockStream} from "./build5-block-sauvola.js";
import {encodeGrayscaleBlocksPng} from "./build5-block-png.js";
export async function blockPipeline(input,w,h,ctx,options=params){
 const blocks=sauvolaPngBlocks(input,w,h,ctx,options);
 return encodeGrayscaleBlocksPng(blocks,w,h,{signal:ctx.signal,onProgress:ctx.reportProgress});
}
export async function runLab({width=1000,height=1000,kind="shadowed",warmups=6,runs=12,offset=0,onEvent=()=>{},signal=new AbortController().signal}={}){
 if(![[1000,1000],[1500,2000],[3072,4080]].some(([w,h])=>w===width&&h===height)||!["shadowed","document","noise","gradient","uniform","edge"].includes(kind)||![3,6,12].includes(warmups)||![6,12,24].includes(runs)||!Number.isSafeInteger(offset)||offset<0||offset>5)throw Error("Invalid settings");
 const names=["4A+PNG","4E","5"],orders=[[0,1,2],[1,2,0],[2,0,1],[0,2,1],[2,1,0],[1,0,2]];
 const {pixels}=makeFixture({width,height,kind,seed:42});
 const report={revision:"CBS-5-BLOCK-1",environment:{userAgent:globalThis.navigator?.userAgent??null,deviceMemoryGiB:globalThis.navigator?.deviceMemory??null,hardwareConcurrency:globalThis.navigator?.hardwareConcurrency??null},fixture:{width,height,kind,seed:42,inputSha256:await sha256(pixels)},params,mode:"pipeline",warmups,runs,offset,rounds:[],complete:false,note:"One explicit staging block plus scratch counted for 5, not physical RAM. Input, retained PNG, native queues and JS overhead excluded. Decode/parity outside timed section. Block variant uses a single 16 ms cooperative scheduler instead of separate kernel and encoder timers."};
 for(let i=0;i<warmups+runs;i++){
  const order=orders[(i+offset)%6].map(n=>names[n]),round={phase:i<warmups?"warmup":"measured",index:i,order,samples:{},parity:[]};report.rounds.push(round);
  let first=null;
  for(const name of order){
   signal.throwIfAborted();onEvent({phase:round.phase,index:i,engine:name,completed:i*3+Object.keys(round.samples).length,total:(warmups+runs)*3});
   const runtime=createRuntime({budgetBytes:params.budgetBytes}),start=performance.now();
   const result=await runtime.run(ctx=>name==="5"?blockPipeline(pixels,width,height,ctx):pipeline(name,pixels,width,height,ctx),{signal});
   const ms=performance.now()-start;
   const out=await unpackPng(result.output.blob,width,height);
   if(name==="5"&&result.peakTrackedBytes!==planBlockStream(width,height).trackedBytes)throw Error("Block memory mismatch");
   round.samples[name]={ms,trackedBytes:result.peakTrackedBytes,retainedScratchBytes:0,pngBytes:result.output.blob.size};
   if(first){const p=comparePixels(first,out);round.parity.push({a:order[0],b:name,...p});if(p.mismatchedPixels)throw Error("Pixel mismatch");}else first=out;
  }
 }
 const measured=report.rounds.filter(r=>r.phase==="measured");
 report.summary={engines:Object.fromEntries(names.map(n=>[n,{ms:stats(measured.map(r=>r.samples[n].ms)),trackedBytes:stats(measured.map(r=>r.samples[n].trackedBytes)),retainedScratchBytes:stats(measured.map(()=>0)),pairedBaseOverCandidate:stats(measured.map(r=>r.samples["4A+PNG"].ms/r.samples[n].ms)),paired4EOverCandidate:stats(measured.map(r=>r.samples["4E"].ms/r.samples[n].ms))}])),comparedPixels:measured.flatMap(r=>r.parity).reduce((s,p)=>s+p.comparedPixels,0),mismatchedPixels:0};report.complete=true;return report;
}
