import {planPngExport} from "../../src/image/png.js";
// Offline grayscale Sauvola. Input is caller-owned; output and scratch are tracked.
const MIB = 1024 * 1024;
function validate(input, width, height, { radius = 15, k = 0.2, R = 128 } = {}) {
  if (!(input instanceof Uint8Array || input instanceof Uint8ClampedArray) ||
      !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || !Number.isSafeInteger(width * height) ||
      input.length !== width * height || width * height > Number.MAX_SAFE_INTEGER / 65025)
    throw new RangeError("Invalid grayscale image");
  if (!Number.isSafeInteger(radius) || radius < 0 || radius > 65535 ||
      !Number.isFinite(k) || k < 0 || k > 1 || !Number.isFinite(R) || R <= 0)
    throw new RangeError("Invalid Sauvola parameters");
  return { radius, k, R };
}
function scratchBytes(w, h, r, rows) {
  return 16 * (w + 1) * (Math.min(h, rows + 2 * r) + 1);
}
export function planSauvola(width, height, radius, budgetBytes = 64 * MIB, maxBandRows = height) {
  if (![width,height,budgetBytes,maxBandRows].every(Number.isSafeInteger) ||
      width < 1 || height < 1 || budgetBytes < 1 || maxBandRows < 1 ||
      !Number.isSafeInteger(radius) || radius < 0 || radius > 65535 ||
      !Number.isSafeInteger(width * height) || width * height > Number.MAX_SAFE_INTEGER / 65025)
    throw new RangeError("Invalid band plan");
  const outputBytes = width * height;
  let lo = 1, hi = Math.min(height, maxBandRows), best = 0;
  while (lo <= hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (outputBytes + scratchBytes(width,height,radius,mid) <= budgetBytes) { best=mid; lo=mid+1; }
    else hi=mid-1;
  }
  if (!best) throw new RangeError("Memory budget too small for Sauvola output and halo");
  const integralBytes = scratchBytes(width,height,radius,best);
  return { bandRows:best, outputBytes, integralBytes, trackedBytes:outputBytes+integralBytes };
}
function build(input,w,top,bottom,sum,square,signal) {
  const stride=w+1;
  sum.fill(0,0,stride); square.fill(0,0,stride);
  for(let y=top;y<bottom;y++){
    signal.throwIfAborted();
    const row=(y-top+1)*stride, prev=row-stride;
    sum[row]=square[row]=0;
    let s=0,q=0;
    for(let x=0;x<w;x++){
      const v=input[y*w+x]; s+=v; q+=v*v;
      sum[row+x+1]=sum[prev+x+1]+s;
      square[row+x+1]=square[prev+x+1]+q;
    }
  }
}
function render(input,out,w,h,start,end,top,sum,square,{radius:r,k,R},signal){
  const stride=w+1;
  for(let y=start;y<end;y++){
    signal.throwIfAborted();
    const y0=Math.max(0,y-r), y1=Math.min(h,y+r+1);
    const a=(y0-top)*stride,b=(y1-top)*stride;
    for(let x=0;x<w;x++){
      const l=Math.max(0,x-r),right=Math.min(w,x+r+1);
      const n=(y1-y0)*(right-l);
      const mean=(sum[b+right]-sum[a+right]-sum[b+l]+sum[a+l])/n;
      const second=(square[b+right]-square[a+right]-square[b+l]+square[a+l])/n;
      const std=Math.sqrt(Math.max(0,second-mean*mean));
      out[y*w+x]=input[y*w+x]>mean*(1+k*(std/R-1))?255:0;
    }
  }
}
// Full-frame reference; same mathematical contract, independently verified by naive tests.
export async function sauvolaReference(input,w,h,ctx,options={}){
  return sauvolaBanded(input,w,h,ctx,{...options, maxBandRows:h, requireFull:true});
}
export async function sauvolaBanded(input,w,h,ctx,options={}){
  const params=validate(input,w,h,options);
  const {signal,reserve,reportProgress}=ctx;
  const plan=planSauvola(w,h,params.radius,options.budgetBytes ?? 64*MIB,options.maxBandRows ?? h);
  if(options.requireFull && plan.bandRows!==h) throw new RangeError("Full-frame reference exceeds budget");
  const releaseOutput=reserve(plan.outputBytes);
  let releaseScratch;
  try {
    releaseScratch=reserve(plan.integralBytes);
    const out=new Uint8Array(plan.outputBytes);
    const sum=new Float64Array(plan.integralBytes/16);
    const square=new Float64Array(plan.integralBytes/16);
    for(let start=0;start<h;start+=plan.bandRows){
      signal.throwIfAborted();
      const end=Math.min(h,start+plan.bandRows);
      const top=Math.max(0,start-params.radius),bottom=Math.min(h,end+params.radius);
      build(input,w,top,bottom,sum,square,signal);
      render(input,out,w,h,start,end,top,sum,square,params,signal);
      reportProgress(end/h);
      if(end<h) await new Promise(resolve=>setTimeout(resolve,0));
    }
    signal.throwIfAborted();
    return out;
  } finally {
    releaseScratch?.(); releaseOutput();
  }
}

// Sliding column sums; no integral image tables, and no repeated halo construction.
// Exact integer sums under the same dimension bound as the reference.
export function planRollingSauvola(width,height,budgetBytes=64*MIB){
 if(![width,height,budgetBytes].every(Number.isSafeInteger)||width<1||height<1||budgetBytes<1||
    !Number.isSafeInteger(width*height)||width*height>Number.MAX_SAFE_INTEGER/65025)
  throw new RangeError("Invalid rolling plan");
 const outputBytes=width*height,scratchBytes=16*width,trackedBytes=outputBytes+scratchBytes;
 if(trackedBytes>budgetBytes)throw new RangeError("Memory budget too small for rolling output and column sums");
 return {outputBytes,scratchBytes,trackedBytes};
}
export async function sauvolaRollingLegacy(input,w,h,ctx,options={}){
 const {radius:r,k,R}=validate(input,w,h,options);
 const {signal,reserve,reportProgress}=ctx;
 const plan=planRollingSauvola(w,h,options.budgetBytes??64*MIB);
 const yieldRows=options.yieldRows??128;
 if(!Number.isSafeInteger(yieldRows)||yieldRows<1)throw RangeError("Invalid rolling yield interval");
 const releaseOutput=reserve(plan.outputBytes);
 let releaseScratch;
 try{
  releaseScratch=reserve(plan.scratchBytes);
  const out=new Uint8Array(plan.outputBytes),cols=new Float64Array(w),squares=new Float64Array(w);
  function updateRow(y,sign){
   const offset=y*w;
   for(let x=0;x<w;x++){const v=input[offset+x];cols[x]+=sign*v;squares[x]+=sign*v*v;}
  }
  for(let y=0;y<Math.min(h,r+1);y++){signal.throwIfAborted();updateRow(y,1);}
  for(let y=0;y<h;y++){
   signal.throwIfAborted();
   if(y>0){
    const leaving=y-r-1,entering=y+r;
    if(leaving>=0)updateRow(leaving,-1);
    if(entering<h)updateRow(entering,1);
   }
   const rows=Math.min(h,y+r+1)-Math.max(0,y-r),offset=y*w;
   let sum=0,square=0;
   for(let x=0;x<Math.min(w,r+1);x++){sum+=cols[x];square+=squares[x];}
   for(let x=0;x<w;x++){
    if(x>0){
     const leaving=x-r-1,entering=x+r;
     if(leaving>=0){sum-=cols[leaving];square-=squares[leaving];}
     if(entering<w){sum+=cols[entering];square+=squares[entering];}
    }
    const n=rows*(Math.min(w,x+r+1)-Math.max(0,x-r));
    const mean=sum/n,second=square/n;
    const std=Math.sqrt(Math.max(0,second-mean*mean));
    out[offset+x]=input[offset+x]>mean*(1+k*(std/R-1))?255:0;
   }
   if((y+1)%yieldRows===0||y+1===h){
    reportProgress((y+1)/h);
    if(y+1<h)await new Promise(resolve=>setTimeout(resolve,0));
   }
  }
  signal.throwIfAborted();return out;
 }finally{releaseScratch?.();releaseOutput();}
}

// Build 5: synchronous row kernel, fused vertical updates, branch-free interior.
// Build 2.1: conservative squared-threshold fast path; original arithmetic at ambiguity.
// For 64 <= R <= 256, mean <= 255 and computed variance <= 65025:
// exact A is in [-255,255], B=k*mean*sqrt(variance)/R <= 1016.02.
// With binary64 round-to-nearest (u=2^-53), propagation through the
// bounded products/divisions gives |Ahat-A| < 1e-12, |Dhat-(A^2-B^2)|
// < 1e-8, and original threshold error < 1e-11 (relative to
// mean*(1-k)+B, using the SAME computed mean and variance).
// Tiny/subnormal k contributes negligible absolute error.
// A signed D margin of 1e-6 gives a gap > (1e-6-1e-8)/1272
// > 7e-10, much larger than original threshold roundoff.
// Near either boundary, execute exactly the reference expression.
// This is a dispatch guard, NOT an output comparison tolerance.
export function guardedSquaredPixel(p,mean,variance,k,R,omk,c,fast){
 if(fast){
  const A=p-mean*omk;
  if(A < -1e-9)return 0;
  if(A > 1e-9){
   const D=A*A-c*mean*mean*variance;
   if(D>1e-6)return 255;
   if(D< -1e-6)return 0;
  }
 }
 return p>mean*(1+k*(Math.sqrt(variance)/R-1))?255:0;
}
// Build 3: reciprocal normalization only for the invariant interior population.
// n is a positive safe integer <= MAX_SAFE_INTEGER/65025, so 1/n is normal.
// Multiplication by its rounded reciprocal adds at most ~2u relative error
// to the exact mean/second moment (u=2^-53); versus division, absolute
// differences are < 1e-12 and < 1e-10 respectively. Variance after clamping
// differs by < 1e-9; c*mean^2 <= 16 on the guarded R range.
// Use wider dispatch margins than Build 2.1 to cover these differences.
// Near the boundary, or outside the guarded R range, use the unmodified
// Build 2.1 division-based decision. No output tolerance is permitted.
export function reciprocalInteriorPixel(p,sum,square,n,inv,k,R,omk,c,fast){
 if(fast){
  const mean=sum*inv,second=square*inv;
  const variance=Math.max(0,second-mean*mean);
  const A=p-mean*omk;
  if(A < -1e-8)return 0;
  if(A > 1e-8){
   const D=A*A-c*mean*mean*variance;
   if(D>1e-5)return 255;
   if(D< -1e-5)return 0;
  }
 }
 const mean=sum/n,second=square/n;
 return guardedSquaredPixel(p,mean,Math.max(0,second-mean*mean),k,R,omk,c,fast);
}
function rollingRow(input,out,cols,squares,w,h,y,r,k,R,omk,c,fast,outOffset=y*w){
 const leaving=y-r-1,entering=y+r;
 if(y>0){
  if(leaving>=0&&entering<h){
   const lo=leaving*w,hi=entering*w;
   for(let x=0;x<w;x++){const a=input[lo+x],b=input[hi+x];cols[x]+=b-a;squares[x]+=b*b-a*a;}
  }else if(entering<h){
   const hi=entering*w;
   for(let x=0;x<w;x++){const b=input[hi+x];cols[x]+=b;squares[x]+=b*b;}
  }else if(leaving>=0){
   const lo=leaving*w;
   for(let x=0;x<w;x++){const a=input[lo+x];cols[x]-=a;squares[x]-=a*a;}
  }
 }
 const rows=Math.min(h,y+r+1)-Math.max(0,y-r),offset=y*w;
 let sum=0,square=0,x=0;
 const initial=Math.min(w,r+1);
 for(let j=0;j<initial;j++){sum+=cols[j];square+=squares[j];}
 // Left edge (including x=0). If the radius spans the image, the generic
 // edge path handles every pixel with both boundaries clipped.
 const leftEnd=Math.min(w,r);
 for(;x<leftEnd;x++){
  if(x>0&&x+r<w){sum+=cols[x+r];square+=squares[x+r];}
  const n=rows*Math.min(w,x+r+1);
  const mean=sum/n,second=square/n,variance=Math.max(0,second-mean*mean);
  out[outOffset+x]=guardedSquaredPixel(input[offset+x],mean,variance,k,R,omk,c,fast);
 }
 // Interior: constant window population, both entering and leaving in range.
 // x=r is special: the left edge has not yet started leaving.
 const interiorEnd=w-r;
 if(x<interiorEnd){
  if(x>0){sum+=cols[x+r];square+=squares[x+r];}
  const n=rows*(2*r+1);
  const inv=fast?1/n:0;
  out[outOffset+x]=reciprocalInteriorPixel(input[offset+x],sum,square,n,inv,k,R,omk,c,fast);
  // Build 4: dispatch once per row, inline the guarded reciprocal hot path.
  // Preserve the first interior sample and exact division fallback.
  if(fast){
   for(x++;x<interiorEnd;x++){
    const a=x-r-1,b=x+r;
    sum+=cols[b]-cols[a];square+=squares[b]-squares[a];
    const p=input[offset+x],mean=sum*inv,second=square*inv;
    const variance=Math.max(0,second-mean*mean),A=p-mean*omk;
    if(A < -1e-8){out[outOffset+x]=0;continue;}
    if(A > 1e-8){
     const D=A*A-c*mean*mean*variance;
     if(D>1e-5){out[outOffset+x]=255;continue;}
     if(D< -1e-5){out[outOffset+x]=0;continue;}
    }
    const exactMean=sum/n,exactSecond=square/n;
    out[outOffset+x]=guardedSquaredPixel(p,exactMean,Math.max(0,exactSecond-exactMean*exactMean),k,R,omk,c,true);
   }
  }else{
   for(x++;x<interiorEnd;x++){
    const a=x-r-1,b=x+r;
    sum+=cols[b]-cols[a];square+=squares[b]-squares[a];
    const mean=sum/n,variance=Math.max(0,square/n-mean*mean);
    out[outOffset+x]=input[offset+x]>mean*(1+k*(Math.sqrt(variance)/R-1))?255:0;
   }
  }
 }
 // Right edge, including narrow images with overlapping edge regions.
 for(;x<w;x++){
  if(x>0){const a=x-r-1,b=x+r;if(a>=0){sum-=cols[a];square-=squares[a];}if(b<w){sum+=cols[b];square+=squares[b];}}
  const n=rows*(Math.min(w,x+r+1)-Math.max(0,x-r));
  const mean=sum/n,second=square/n,variance=Math.max(0,second-mean*mean);
  out[outOffset+x]=guardedSquaredPixel(input[offset+x],mean,variance,k,R,omk,c,fast);
 }
}
export async function sauvolaRolling(input,w,h,ctx,options={}){
 const {radius:r,k,R}=validate(input,w,h,options),{signal,reserve,reportProgress}=ctx;
 const fast=R>=64&&R<=256,omk=1-k,c=fast?(k*k)/(R*R):0;
 const plan=planRollingSauvola(w,h,options.budgetBytes??64*MIB);
 const fixed=options.yieldRows;
 const sliceMs=options.sliceMs??32;
 if(fixed!==undefined&&(!Number.isSafeInteger(fixed)||fixed<1))throw RangeError("Invalid rolling yield interval");
 if(!Number.isFinite(sliceMs)||sliceMs<1||sliceMs>1000)throw RangeError("Invalid rolling time slice");
 const releaseOutput=reserve(plan.outputBytes);let releaseScratch;
 try{
  releaseScratch=reserve(plan.scratchBytes);
  const out=new Uint8Array(plan.outputBytes),cols=new Float64Array(w),squares=new Float64Array(w);
  let last=performance.now();
  for(let y=0;y<Math.min(h,r+1);y++){
   signal.throwIfAborted();const offset=y*w;
   for(let x=0;x<w;x++){const v=input[offset+x];cols[x]+=v;squares[x]+=v*v;}
   if(fixed===undefined&&(y+1)%16===0&&performance.now()-last>=sliceMs){
    await new Promise(resolve=>setTimeout(resolve,0));last=performance.now();
   }
  }
  for(let y=0;y<h;y++){
   signal.throwIfAborted();
   rollingRow(input,out,cols,squares,w,h,y,r,k,R,omk,c,fast);
   if(y+1===h||(fixed!==undefined?(y+1)%fixed===0:((y+1)%16===0&&performance.now()-last>=sliceMs))){
    reportProgress((y+1)/h);
    if(y+1<h){await new Promise(resolve=>setTimeout(resolve,0));last=performance.now();}
   }
  }
  signal.throwIfAborted();return out;
 }finally{releaseScratch?.();releaseOutput();}
}


 // Build 5: produce complete filter-0 PNG staging blocks directly.
 // Every yielded block owns its bytes; never mutate a block after enqueue.
 // No full binary image, intermediate row allocation or per-row copy.

export function planOptimizedBlocks(w,h,bitDepth=8){
 const png=planPngExport(w,h);
 if(bitDepth!==1&&bitDepth!==8)throw RangeError("Invalid bit depth");
 const rowBytes=(bitDepth===1?Math.ceil(w/8):w)+1,rowsPerBlock=Math.floor(65536/rowBytes);
 const maxRawBlockBytes=Math.min(h,rowsPerBlock)*rowBytes;
 return {...png,bitDepth,rowBytes,rowsPerBlock,maxRawBlockBytes,scratchBytes:16*w+(bitDepth===1?w:0),trackedBytes:16*w+(bitDepth===1?w:0)+maxRawBlockBytes};
}
// One channel per job, at most one pending message; no busy microtask loop.
export function createYieldController(method="auto",metrics=null){
 if(!["timer","auto","message"].includes(method))throw RangeError("Invalid scheduler");
 const backend=method==="timer"?"timer":method==="auto"&&typeof globalThis.scheduler?.yield==="function"?"scheduler":typeof MessageChannel==="function"?"message":"timer";
 let channel=null,pending=null,closed=false;
 if(backend==="message"){
  channel=new MessageChannel();
  channel.port1.onmessage=()=>{const resolve=pending;pending=null;resolve?.();};
 }
 const pause=()=>{
  if(closed)throw Error("Closed scheduler");
  if(backend==="scheduler")return globalThis.scheduler.yield();
  if(backend==="timer")return new Promise(resolve=>setTimeout(resolve,0));
  return new Promise(resolve=>{if(pending)throw Error("Concurrent yield");pending=resolve;channel.port2.postMessage(0);});
 };
 if(metrics){metrics.backend=backend;metrics.yields=0;metrics.yieldWaitMs=0;metrics.maxYieldWaitMs=0;}
 return {backend,pause:metrics?async()=>{const t=performance.now();await pause();const dt=performance.now()-t;metrics.yields++;metrics.yieldWaitMs+=dt;metrics.maxYieldWaitMs=Math.max(metrics.maxYieldWaitMs,dt);}:pause,close(){closed=true;channel?.port1.close();channel?.port2.close();}};
}
export function packBinaryRow(row,raw,offset){
 let x=0,j=offset;
 for(;x+7<row.length;x+=8){
  raw[j++]=(row[x]&128)|((row[x+1]&128)>>>1)|((row[x+2]&128)>>>2)|((row[x+3]&128)>>>3)|((row[x+4]&128)>>>4)|((row[x+5]&128)>>>5)|((row[x+6]&128)>>>6)|((row[x+7]&128)>>>7);
 }
 if(x<row.length){let b=0,shift=7;for(;x<row.length;x++,shift--)b|=(row[x]>>>7)<<shift;raw[j]=b;}
}
export async function* optimizedPngBlocks(input,w,h,ctx,options={}){
 const {radius:r,k,R}=validate(input,w,h,options),{signal,reserve}=ctx;
 const fast=R>=64&&R<=256,omk=1-k,c=fast?(k*k)/(R*R):0;
 const bitDepth=options.bitDepth??8,plan=planOptimizedBlocks(w,h,bitDepth),budget=options.budgetBytes??64*MIB;
 if(!Number.isSafeInteger(budget)||budget<plan.trackedBytes)throw RangeError("Memory budget too small for block streaming");
 const fixed=options.yieldRows,sliceMs=options.sliceMs??16;
 if(fixed!==undefined&&(!Number.isSafeInteger(fixed)||fixed<1))throw RangeError("Invalid rolling yield interval");
 if(!Number.isFinite(sliceMs)||sliceMs<1||sliceMs>1000)throw RangeError("Invalid rolling time slice");
 const release=reserve(plan.trackedBytes);let scheduler;
 try{
  scheduler=createYieldController(options.yieldMethod??"auto",options.metrics??null);
  const pause=scheduler.pause,cols=new Float64Array(w),squares=new Float64Array(w),row=bitDepth===1?new Uint8Array(w):null;
  let last=performance.now();
  for(let y=0;y<Math.min(h,r+1);y++){
   signal.throwIfAborted();const offset=y*w;
   for(let x=0;x<w;x++){const v=input[offset+x];cols[x]+=v;squares[x]+=v*v;}
   if(fixed===undefined&&(y+1)%16===0&&performance.now()-last>=sliceMs){
    await pause();signal.throwIfAborted();last=performance.now();
   }
  }
  for(let start=0;start<h;start+=plan.rowsPerBlock){
   const n=Math.min(plan.rowsPerBlock,h-start),raw=new Uint8Array(n*plan.rowBytes);
   if(bitDepth===1){
    for(let j=0;j<n;j++){
     const y=start+j;signal.throwIfAborted();
     rollingRow(input,row,cols,squares,w,h,y,r,k,R,omk,c,fast,0);
     packBinaryRow(row,raw,j*plan.rowBytes+1);
     if(y+1<h&&(fixed!==undefined?(y+1)%fixed===0:((y+1)%16===0&&performance.now()-last>=sliceMs))){
      await pause();signal.throwIfAborted();last=performance.now();
     }
    }
   }else{
    for(let j=0;j<n;j++){
     const y=start+j;signal.throwIfAborted();
     rollingRow(input,raw,cols,squares,w,h,y,r,k,R,omk,c,fast,j*plan.rowBytes+1);
     if(y+1<h&&(fixed!==undefined?(y+1)%fixed===0:((y+1)%16===0&&performance.now()-last>=sliceMs))){
      await pause();signal.throwIfAborted();last=performance.now();
     }
    }
   }
   signal.throwIfAborted();yield raw;
  }
  signal.throwIfAborted();
 }finally{try{scheduler?.close();}finally{release();}}
}
