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
export async function sauvolaRolling(input,w,h,ctx,options={}){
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
