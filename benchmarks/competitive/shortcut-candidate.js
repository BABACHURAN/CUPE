// Benchmark-only candidate based on production blob c512c5d43892a06e51851b24bdb4cf94d772b08e.
// No array, scheduling, or parameter changes. Never approximate the threshold.
const MIB=1024*1024;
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

export function planRollingSauvola(width,height,budgetBytes=64*MIB){
 if(![width,height,budgetBytes].every(Number.isSafeInteger)||width<1||height<1||budgetBytes<1||
    !Number.isSafeInteger(width*height)||width*height>Number.MAX_SAFE_INTEGER/65025)
  throw new RangeError("Invalid rolling plan");
 const outputBytes=width*height,scratchBytes=16*width,trackedBytes=outputBytes+scratchBytes;
 if(trackedBytes>budgetBytes)throw new RangeError("Memory budget too small for rolling output and column sums");
 return {outputBytes,scratchBytes,trackedBytes};
}

export function threshold(v,sum,square,n,k,R){
 const mean=sum/n;
 // Exact integer moments of 8-bit samples imply variance <= 255^2/4.
 // For R>=128 the gap from max std=127.5 is much larger than binary64
 // rounding error (mean<=255, second<=65025). Thus threshold<=mean.
 // Monotonic floating-point operations also give threshold>=mean*(1-k).
 // For R<128, including extreme positive finite R, preserve original arithmetic.
 if(R>=128){
  if(v>mean)return 255;
  if(v<=mean*(1-k))return 0;
 }
 const second=square/n,std=Math.sqrt(Math.max(0,second-mean*mean));
 return v>mean*(1+k*(std/R-1))?255:0;
}
function rollingRow(input,out,cols,squares,w,h,y,r,k,R){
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
  out[offset+x]=threshold(input[offset+x],sum,square,n,k,R);
 }
 // Interior: constant window population, both entering and leaving in range.
 // x=r is special: the left edge has not yet started leaving.
 const interiorEnd=w-r;
 if(x<interiorEnd){
  if(x>0){sum+=cols[x+r];square+=squares[x+r];}
  const n=rows*(2*r+1);
  out[offset+x]=threshold(input[offset+x],sum,square,n,k,R);
  for(x++;x<interiorEnd;x++){
   const a=x-r-1,b=x+r;
   sum+=cols[b]-cols[a];square+=squares[b]-squares[a];
   out[offset+x]=threshold(input[offset+x],sum,square,n,k,R);
  }
 }
 // Right edge, including narrow images with overlapping edge regions.
 for(;x<w;x++){
  if(x>0){const a=x-r-1,b=x+r;if(a>=0){sum-=cols[a];square-=squares[a];}if(b<w){sum+=cols[b];square+=squares[b];}}
  const n=rows*(Math.min(w,x+r+1)-Math.max(0,x-r));
  out[offset+x]=threshold(input[offset+x],sum,square,n,k,R);
 }
}

export async function sauvolaShortcutCandidate(input,w,h,ctx,options={}){
 const {radius:r,k,R}=validate(input,w,h,options),{signal,reserve,reportProgress}=ctx;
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
   rollingRow(input,out,cols,squares,w,h,y,r,k,R);
   if(y+1===h||(fixed!==undefined?(y+1)%fixed===0:((y+1)%16===0&&performance.now()-last>=sliceMs))){
    reportProgress((y+1)/h);
    if(y+1<h){await new Promise(resolve=>setTimeout(resolve,0));last=performance.now();}
   }
  }
  signal.throwIfAborted();return out;
 }finally{releaseScratch?.();releaseOutput();}
}
