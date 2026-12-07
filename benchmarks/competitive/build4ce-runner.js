import {makeFixture} from "./fixtures.js";
import {sha256,comparePixels} from "./runner.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling as a} from "../../src/image/sauvola.js";
import {sauvolaRolling as b3} from "./build3-frozen-sauvola.js";
import {sauvolaRolling as c} from "./build4c-sauvola.js";
import {createRollingSession} from "./build4d-sauvola.js";
import {sauvolaRollingRows} from "./build4e-sauvola.js";
import {encodeGrayscaleRowsPng} from "./build4e-png.js";
import {encodeGrayscalePng,planPngExport} from "../../src/image/png.js";
const budgetBytes=64*1024*1024;
export const params={radius:15,k:.2,R:128,budgetBytes};
export function stats(a){const v=[...a].sort((x,y)=>x-y),q=p=>{const i=(v.length-1)*p,l=Math.floor(i);return v[l]+(v[Math.ceil(i)]-v[l])*(i-l)};return {count:v.length,median:q(.5),iqr:q(.75)-q(.25),min:v[0],max:v.at(-1)};}
export async function pipeline(name,input,w,h,ctx,opts=params){
 if(name==="4A+PNG"){
  const release=ctx.reserve(w*h);
  try{
   // Kernel output's reservation overlaps the external hold during creation;
   // release the external hold before running, then reserve it again while encoding.
  }finally{release();}
  const output=await a(input,w,h,{...ctx,reportProgress:v=>ctx.reportProgress(v*.5)},opts);
  const hold=ctx.reserve(output.byteLength);
  let block;
  try{block=ctx.reserve(planPngExport(w,h).maxRawBlockBytes);return await encodeGrayscalePng(output,w,h,{signal:ctx.signal,onProgress:v=>ctx.reportProgress(.5+.5*v)});}
  finally{block?.();hold();}
 }
 if(name==="4E"){
  const rows=sauvolaRollingRows(input,w,h,{...ctx,reportProgress:()=>{}},opts);
  return encodeGrayscaleRowsPng(rows,w,h,{signal:ctx.signal,onProgress:ctx.reportProgress,reserve:ctx.reserve});
 }
 throw Error("Unknown pipeline");
}
// Independent PNG unpacker for validation only (outside timed jobs).
export async function unpackPng(blob,w,h){
 const bytes=new Uint8Array(await blob.arrayBuffer()),dv=new DataView(bytes.buffer),parts=[];
 if(bytes.length<33||bytes[0]!==137||dv.getUint32(16)!==w||dv.getUint32(20)!==h||bytes[24]!==8||bytes[25]!==0)throw Error("Unexpected PNG format");
 for(let i=8;i+12<=bytes.length;){const n=dv.getUint32(i),type=String.fromCharCode(...bytes.subarray(i+4,i+8));if(i+12+n>bytes.length)throw Error("Truncated PNG");if(type==="IDAT")parts.push(bytes.subarray(i+8,i+8+n));i+=n+12;if(type==="IEND")break;}
 const raw=new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
 if(raw.length!==(w+1)*h)throw Error("Bad PNG raw length");
 const output=new Uint8Array(w*h);
 for(let y=0;y<h;y++){if(raw[y*(w+1)]!==0)throw Error("Unexpected PNG filter");output.set(raw.subarray(y*(w+1)+1,(y+1)*(w+1)),y*w);}
 return output;
}
export async function runLab({width=1000,height=1000,kind="shadowed",mode="kernel",warmups=8,runs=16,offset=0,onEvent=()=>{},signal=new AbortController().signal}={}){
 if(![[1000,1000],[1500,2000],[3072,4080]].some(([w,h])=>w===width&&h===height)||!["shadowed","document","noise","gradient","uniform","edge"].includes(kind)||!["kernel","pipeline"].includes(mode)||![4,8].includes(warmups)||![4,16].includes(runs)||![0,1,2,3].includes(offset))throw Error("Invalid settings");
 const {pixels}=makeFixture({width,height,kind,seed:42}),pool=createRollingSession(),names=mode==="kernel"?["3","4A","4C","4D"]:["4A+PNG","4E"],orders=mode==="kernel"?[[0,1,3,2],[1,2,0,3],[2,3,1,0],[3,0,2,1]]:[[0,1],[1,0]];
 const report={revision:"CBS-4CE-1",environment:{userAgent:globalThis.navigator?.userAgent??null,deviceMemoryGiB:globalThis.navigator?.deviceMemory??null,hardwareConcurrency:globalThis.navigator?.hardwareConcurrency??null},fixture:{width,height,kind,seed:42,inputSha256:await sha256(pixels)},params,mode,warmups,runs,offset,rounds:[],complete:false,note:"Tracked allocations exclude caller input, JS/native GC, retained PNG chunks and native stream queues; not physical RAM. 4D retained scratch reported separately; pipeline decode verification outside timing."};
 try{
  for(let i=0;i<warmups+runs;i++){
   const order=orders[(i+offset)%orders.length].map(n=>names[n]),round={phase:i<warmups?"warmup":"measured",index:i,order,samples:{},parity:[]};report.rounds.push(round);
   let first=null;
   for(const name of order){
    signal.throwIfAborted();onEvent({phase:round.phase,index:i,engine:name,completed:i*names.length+Object.keys(round.samples).length,total:(warmups+runs)*names.length});
    const runtime=createRuntime({budgetBytes}),start=performance.now();
    const result=await runtime.run(ctx=>mode==="pipeline"?pipeline(name,pixels,width,height,ctx):name==="4D"?pool.run(pixels,width,height,ctx,params):({"3":b3,"4A":a,"4C":c}[name])(pixels,width,height,ctx,params),{signal});
    const ms=performance.now()-start;
    const out=mode==="pipeline"?await unpackPng(result.output.blob,width,height):result.output;
    const sample={ms,trackedBytes:result.peakTrackedBytes,retainedScratchBytes:name==="4D"?pool.retainedBytes:0,...(mode==="pipeline"?{pngBytes:result.output.blob.size}: {})};round.samples[name]=sample;
    if(out.length!==width*height)throw Error("Output length");
    if(mode==="kernel"&&result.peakTrackedBytes!==width*height+16*width)throw Error("Kernel allocation mismatch");
    if(mode==="pipeline"&&name==="4E"&&result.peakTrackedBytes!==17*width+planPngExport(width,height).maxRawBlockBytes)throw Error("Streaming allocation mismatch");
    if(first){const p=comparePixels(first,out);round.parity.push({a:order[0],b:name,...p});if(p.mismatchedPixels)throw Error("Pixel mismatch");}else first=out;
   }
  }
  const measured=report.rounds.filter(r=>r.phase==="measured"),base=mode==="kernel"?"4A":"4A+PNG";
  report.summary={engines:Object.fromEntries(names.map(n=>[n,{ms:stats(measured.map(r=>r.samples[n].ms)),trackedBytes:stats(measured.map(r=>r.samples[n].trackedBytes)),retainedScratchBytes:stats(measured.map(r=>r.samples[n].retainedScratchBytes)),pairedBaseOverCandidate:stats(measured.map(r=>r.samples[base].ms/r.samples[n].ms))}])),comparedPixels:measured.flatMap(r=>r.parity).reduce((s,p)=>s+p.comparedPixels,0),mismatchedPixels:0};
  report.complete=true;return report;
 }finally{pool.dispose();}
}
