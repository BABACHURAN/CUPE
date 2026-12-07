import {makeFixture} from "./fixtures.js";
import {sha256,comparePixels} from "./runner.js";
import {createRuntime} from "../../src/core/runtime.js";
import {pipeline,unpackPng,stats,params} from "./build4ce-runner.js";
import {blockPipeline} from "./build5-runner.js";
import {optimizedPngBlocks,planOptimizedBlocks} from "./build51-sauvola.js";
import {encodeOptimizedPng} from "./build51-png.js";
export const configs=Object.freeze({
 "5.1-T32":{sliceMs:32,yieldMethod:"timer",bitDepth:8},
 "5.1-Y16":{sliceMs:16,yieldMethod:"auto",bitDepth:8},
 "5.1-Y32":{sliceMs:32,yieldMethod:"auto",bitDepth:8},
 "5.1-P32":{sliceMs:32,yieldMethod:"auto",bitDepth:1}
});
export async function optimizedPipeline(input,w,h,ctx,options={}){
 const bitDepth=options.bitDepth??8;
 return encodeOptimizedPng(optimizedPngBlocks(input,w,h,ctx,options),w,h,{signal:ctx.signal,onProgress:ctx.reportProgress,bitDepth});
}
// Validate 1-bit data independently of the encoder's packing implementation.
export async function unpackBinaryPng(blob,w,h){
 const bytes=new Uint8Array(await blob.arrayBuffer()),dv=new DataView(bytes.buffer),parts=[];
 if(bytes.length<33||bytes[0]!==137||dv.getUint32(16)!==w||dv.getUint32(20)!==h||bytes[24]!==1||bytes[25]!==0||bytes[28]!==0)throw Error("Unexpected 1-bit PNG");
 let ended=false;
 for(let i=8;i+12<=bytes.length;){const n=dv.getUint32(i),type=String.fromCharCode(...bytes.subarray(i+4,i+8));if(i+12+n>bytes.length)throw Error("Truncated PNG");if(type==="IDAT")parts.push(bytes.subarray(i+8,i+8+n));i+=n+12;if(type==="IEND"){if(i!==bytes.length)throw Error("Trailing PNG data");ended=true;break;}}
 if(!ended)throw Error("Missing IEND");
 const stride=Math.ceil(w/8)+1,raw=new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
 if(raw.length!==stride*h)throw Error("Bad raw length");
 const out=new Uint8Array(w*h);
 for(let y=0;y<h;y++){
  const pos=y*stride;if(raw[pos]!==0)throw Error("Unexpected filter");
  for(let x=0;x<w;x++)out[y*w+x]=((raw[pos+1+(x>>>3)]>>>(7-(x&7)))&1)*255;
  if(w%8&&(raw[pos+stride-1]&((1<<(8-w%8))-1)))throw Error("Nonzero padding bits");
 }
 return out;
}
export async function runLab({width=1000,height=1000,kind="shadowed",mode="performance",warmups=6,runs=12,offset=0,onEvent=()=>{},signal=new AbortController().signal}={}){
 if(![[1000,1000],[1500,2000],[3072,4080]].some(([w,h])=>w===width&&h===height)||!["shadowed","document","noise","gradient","uniform","edge"].includes(kind)||!["performance","diagnostic"].includes(mode)||![6,12].includes(warmups)||![6,12,24].includes(runs)||!Number.isSafeInteger(offset)||offset<0||offset>5)throw Error("Invalid settings");
 const names=["4A+PNG","5",...Object.keys(configs)],orderBase=[0,1,5,2,4,3];
 const {pixels}=makeFixture({width,height,kind,seed:42});
 const backend=typeof globalThis.scheduler?.yield==="function"?"scheduler":typeof MessageChannel==="function"?"message":"timer";
 const report={revision:"CBS-51-OPT-1",environment:{userAgent:globalThis.navigator?.userAgent??null,deviceMemoryGiB:globalThis.navigator?.deviceMemory??null,hardwareConcurrency:globalThis.navigator?.hardwareConcurrency??null,autoYieldBackend:backend},fixture:{width,height,kind,seed:42,inputSha256:await sha256(pixels)},params,configs,mode,warmups,runs,offset,rounds:[],complete:false,note:"Tracked explicit block+scratch, not physical RAM. P32 changes PNG bit depth to 1, decoded binary pixels must match. Diagnostic timer metrics perturb timings, and residual wall time is not CPU time. Baseline 5 is frozen except in diagnostic mode, where the equivalent timer16 8-bit candidate is instrumented. 4A not instrumented."};
 for(let i=0;i<warmups+runs;i++){
  const order=orderBase.map(n=>names[(n+i+offset)%6]),round={phase:i<warmups?"warmup":"measured",index:i,order,samples:{},parity:[]};report.rounds.push(round);
  let first=null;
  for(const name of order){
   signal.throwIfAborted();onEvent({phase:round.phase,index:i,engine:name,completed:i*6+Object.keys(round.samples).length,total:(warmups+runs)*6});
   const metrics=mode==="diagnostic"&&name!=="4A+PNG"?{}:null,opts={...params,...(configs[name]??{sliceMs:16,yieldMethod:"timer",bitDepth:8}),...(metrics?{metrics}:{})};
   const runtime=createRuntime({budgetBytes:params.budgetBytes}),start=performance.now();
   const result=await runtime.run(ctx=>name==="4A+PNG"?pipeline(name,pixels,width,height,ctx):name==="5"&&!metrics?blockPipeline(pixels,width,height,ctx):optimizedPipeline(pixels,width,height,ctx,opts),{signal});
   const ms=performance.now()-start;
   const out=opts.bitDepth===1?await unpackBinaryPng(result.output.blob,width,height):await unpackPng(result.output.blob,width,height);
   const expected=name==="4A+PNG"?width*height+Math.floor(65536/(width+1))*(width+1):planOptimizedBlocks(width,height,opts.bitDepth).trackedBytes;
   if(result.peakTrackedBytes!==expected)throw Error("Allocation mismatch "+name);
   round.samples[name]={ms,trackedBytes:result.peakTrackedBytes,pngBytes:result.output.blob.size,bitDepth:opts.bitDepth,...(metrics?{...metrics,residualWallMs:ms-metrics.yieldWaitMs}:{})};
   if(first){const p=comparePixels(first,out);round.parity.push({a:order[0],b:name,...p});if(p.mismatchedPixels)throw Error("Pixel mismatch");}else first=out;
  }
 }
 const measured=report.rounds.filter(r=>r.phase==="measured");
 report.summary={engines:Object.fromEntries(names.map(n=>[n,{ms:stats(measured.map(r=>r.samples[n].ms)),trackedBytes:stats(measured.map(r=>r.samples[n].trackedBytes)),pngBytes:stats(measured.map(r=>r.samples[n].pngBytes)),pairedBaseOverCandidate:stats(measured.map(r=>r.samples["4A+PNG"].ms/r.samples[n].ms)),paired5OverCandidate:stats(measured.map(r=>r.samples["5"].ms/r.samples[n].ms)),...(mode==="diagnostic"&&n!=="4A+PNG"?Object.fromEntries(["yields","yieldWaitMs","maxYieldWaitMs","residualWallMs"].map(k=>[k,stats(measured.map(r=>r.samples[n][k]))])):{})}])),comparedPixels:measured.flatMap(r=>r.parity).reduce((s,p)=>s+p.comparedPixels,0),mismatchedPixels:0};report.complete=true;return report;
}
