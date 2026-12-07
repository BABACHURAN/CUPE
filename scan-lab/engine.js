import {createRuntime} from "../src/core/runtime.js";
import {sauvolaRolling} from "../src/image/sauvola.js";
import {encodeGrayscalePng,planPngExport} from "../src/image/png.js";
import {optimizedPngBlocks,planOptimizedBlocks} from "../benchmarks/competitive/build51-sauvola.js";
import {encodeOptimizedPng} from "../benchmarks/competitive/build51-png.js";
export const REVISION="v0.2.0-alpha.4-scan-lab";
export async function scan(gray,w,h,ctx,opts,mode){
 if(mode==="4A"){
  const out=await sauvolaRolling(gray,w,h,{...ctx,reportProgress:v=>ctx.reportProgress(v*.5)},opts);
  const hold=ctx.reserve(out.byteLength);let block;
  try{block=ctx.reserve(planPngExport(w,h).maxRawBlockBytes);return await encodeGrayscalePng(out,w,h,{signal:ctx.signal,onProgress:v=>ctx.reportProgress(.5+.5*v)});}
  finally{block?.();hold();}
 }
 if(!["P32","Y16"].includes(mode))throw Error("Unknown scan engine");
 const bitDepth=mode==="P32"?1:8;
 return encodeOptimizedPng(optimizedPngBlocks(gray,w,h,ctx,{...opts,bitDepth,sliceMs:mode==="P32"?32:16,yieldMethod:"auto"}),w,h,{bitDepth,signal:ctx.signal,onProgress:ctx.reportProgress});
}
// Verify decoded scanlines without allocating a full decoded image.
// Only bounded row buffers are retained by this verifier; native queues and
// compressed IDAT payloads still use memory. Inputs are trusted local encoder outputs.
async function openRows(blob,w,h,depth){
 const bytes=new Uint8Array(await blob.arrayBuffer()),dv=new DataView(bytes.buffer),parts=[];
 if(bytes.length<33||bytes[0]!==137||dv.getUint32(16)!==w||dv.getUint32(20)!==h||bytes[24]!==depth||bytes[25]!==0||bytes[28]!==0)throw Error("Unexpected PNG header");
 let end=false;
 for(let i=8;i+12<=bytes.length;){const n=dv.getUint32(i),type=String.fromCharCode(...bytes.subarray(i+4,i+8));if(i+12+n>bytes.length)throw Error("Truncated PNG");if(type==="IDAT")parts.push(bytes.subarray(i+8,i+8+n));i+=12+n;if(type==="IEND"){if(i!==bytes.length)throw Error("Trailing bytes");end=true;break;}}
 if(!end||!parts.length)throw Error("Missing PNG chunks");
 const stride=(depth===1?Math.ceil(w/8):w)+1,row=new Uint8Array(stride),reader=new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
 let chunk=null,pos=0;
 return {async next(){let n=0;while(n<stride){if(!chunk||pos===chunk.length){const item=await reader.read();if(item.done)throw Error("Truncated scanlines");chunk=item.value;pos=0;if(!chunk.length)continue;}const len=Math.min(stride-n,chunk.length-pos);row.set(chunk.subarray(pos,pos+len),n);pos+=len;n+=len;}
 if(row[0]!==0)throw Error("Unexpected PNG filter");if(depth===1&&w%8&&(row[stride-1]&((1<<(8-w%8))-1)))throw Error("Nonzero padding");return row;},
 async finish(){if(chunk&&pos!==chunk.length)throw Error("Extra scanline data");for(;;){const r=await reader.read();if(r.done)break;if(r.value.length)throw Error("Extra scanline data");}},
 async close(){try{await reader.cancel();}catch{}finally{reader.releaseLock();}}};
}
export async function compareScans(a,b,w,h,da=8,db=1){
 const x=await openRows(a,w,h,da);let y;
 try{y=await openRows(b,w,h,db);let mismatchedPixels=0;
 for(let i=0;i<h;i++){const ar=await x.next(),br=await y.next();for(let j=0;j<w;j++){const av=da===1?255*((ar[1+(j>>>3)]>>>(7-(j&7)))&1):ar[j+1];const bv=db===1?255*((br[1+(j>>>3)]>>>(7-(j&7)))&1):br[j+1];if(av!==bv)mismatchedPixels++;}}
 await x.finish();await y.finish();return {comparedPixels:w*h,mismatchedPixels};}
 finally{await x.close();await y?.close();}
}
const stats=v=>{const s=[...v].sort((a,b)=>a-b),q=p=>{const i=(s.length-1)*p,l=Math.floor(i);return s[l]+(s[Math.ceil(i)]-s[l])*(i-l);};return {median:q(.5),iqr:q(.75)-q(.25),min:s[0],max:s.at(-1)};};
export async function runScan({gray,w,h,mode="compare",runs=2,radius=15,k=.2,budgetBytes=67108864,onProgress=()=>{}}){
 if(!["compare","P32","Y16"].includes(mode)||![1,2,4].includes(runs)||!Number.isInteger(radius)||radius<0||radius>100||!Number.isFinite(k)||k<0||k>1)throw Error("Invalid scan settings");
 const modes=mode==="compare"?["4A","P32"]: [mode],opts={radius,k,R:128,budgetBytes};
 const report={revision:REVISION,width:w,height:h,mode,runs,parameters:opts,environment:{userAgent:globalThis.navigator?.userAgent??null,deviceMemoryGiB:globalThis.navigator?.deviceMemory??null,hardwareConcurrency:globalThis.navigator?.hardwareConcurrency??null,scheduler:typeof globalThis.scheduler?.yield==="function"?"scheduler":typeof MessageChannel==="function"?"message":"timer"},rounds:[],complete:false,note:"Pipeline timing starts after grayscale conversion. Includes threshold + PNG; excludes decode, preview and exact verification. Tracked allocations exclude input, compressed output, native queues and browser memory. One warmup round; balanced pair order for even measured runs."};
 let output=null,completed=0;
 const total=(runs+1)*modes.length;
 for(let i=0;i<=runs;i++){
  const order=i%2?[...modes].reverse():modes.slice(),round={phase:i===0?"warmup":"measured",order,samples:{},parity:null},blobs={};report.rounds.push(round);
  for(const engine of order){const runtime=createRuntime({budgetBytes}),start=performance.now();const r=await runtime.run(ctx=>scan(gray,w,h,ctx,opts,engine),{onProgress:p=>onProgress((completed+p)/total,engine+" · "+round.phase)});const ms=performance.now()-start;
   const expected=engine==="4A"?w*h+Math.max(16*w,planPngExport(w,h).maxRawBlockBytes):planOptimizedBlocks(w,h,engine==="P32"?1:8).trackedBytes;
   if(r.peakTrackedBytes!==expected)throw Error("Tracked allocation mismatch");
   blobs[engine]=r.output.blob;round.samples[engine]={ms,trackedBytes:r.peakTrackedBytes,pngBytes:r.output.blob.size,bitDepth:engine==="P32"?1:8};completed++;
  }
  if(mode==="compare"){onProgress(completed/total,"Checking exact pixels");round.parity=await compareScans(blobs["4A"],blobs.P32,w,h);if(round.parity.mismatchedPixels)throw Error("Pixel parity failed");}
  output=blobs[mode==="Y16"?"Y16":"P32"];
 }
 const measured=report.rounds.filter(r=>r.phase==="measured");
 report.summary={engines:Object.fromEntries(modes.map(n=>[n,{ms:stats(measured.map(r=>r.samples[n].ms)),trackedBytes:stats(measured.map(r=>r.samples[n].trackedBytes)),pngBytes:stats(measured.map(r=>r.samples[n].pngBytes))}])),paired4AOverP32:mode==="compare"?stats(measured.map(r=>r.samples["4A"].ms/r.samples.P32.ms)):null,comparedPixels:mode==="compare"?measured.reduce((n,r)=>n+r.parity.comparedPixels,0):null,mismatchedPixels:mode==="compare"?measured.reduce((n,r)=>n+r.parity.mismatchedPixels,0):null};report.complete=true;return {report,blob:output};
}
