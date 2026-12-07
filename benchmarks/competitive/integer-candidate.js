// Benchmark-only experiment, derived from src/image/sauvola.js blob c512c5d43892a06e51851b24bdb4cf94d772b08e.
// Keep rollingRow and arithmetic order unchanged. Never use bitwise horizontal totals.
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

export function planIntegerColumns(w,h,r,budgetBytes=64*MIB){
 if(![w,h,r,budgetBytes].every(Number.isSafeInteger)||w<1||h<1||r<0||r>65535||budgetBytes<1||
    !Number.isSafeInteger(w*h)||w*h>Number.MAX_SAFE_INTEGER/65025)throw new RangeError("Invalid integer plan");
 const maxRows=Math.min(h,2*r+1);
 // Every vertical sum of squares is <= maxRows*255^2. Fused updates
 // store only the final nonnegative sum. Horizontal accumulators stay Number.
 const columnType=maxRows*65025<=0xffffffff?"uint32":"float64";
 const outputBytes=w*h,scratchBytes=(columnType==="uint32"?8:16)*w;
 const trackedBytes=outputBytes+scratchBytes;
 if(trackedBytes>budgetBytes)throw new RangeError("Memory budget too small for integer candidate");
 return {columnType,maxRows,outputBytes,scratchBytes,trackedBytes};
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
  const mean=sum/n,second=square/n,std=Math.sqrt(Math.max(0,second-mean*mean));
  out[offset+x]=input[offset+x]>mean*(1+k*(std/R-1))?255:0;
 }
 // Interior: constant window population, both entering and leaving in range.
 // x=r is special: the left edge has not yet started leaving.
 const interiorEnd=w-r;
 if(x<interiorEnd){
  if(x>0){sum+=cols[x+r];square+=squares[x+r];}
  const n=rows*(2*r+1);
  let mean=sum/n,second=square/n,std=Math.sqrt(Math.max(0,second-mean*mean));
  out[offset+x]=input[offset+x]>mean*(1+k*(std/R-1))?255:0;
  for(x++;x<interiorEnd;x++){
   const a=x-r-1,b=x+r;
   sum+=cols[b]-cols[a];square+=squares[b]-squares[a];
   mean=sum/n;second=square/n;std=Math.sqrt(Math.max(0,second-mean*mean));
   out[offset+x]=input[offset+x]>mean*(1+k*(std/R-1))?255:0;
  }
 }
 // Right edge, including narrow images with overlapping edge regions.
 for(;x<w;x++){
  if(x>0){const a=x-r-1,b=x+r;if(a>=0){sum-=cols[a];square-=squares[a];}if(b<w){sum+=cols[b];square+=squares[b];}}
  const n=rows*(Math.min(w,x+r+1)-Math.max(0,x-r));
  const mean=sum/n,second=square/n,std=Math.sqrt(Math.max(0,second-mean*mean));
  out[offset+x]=input[offset+x]>mean*(1+k*(std/R-1))?255:0;
 }
}

export async function sauvolaIntegerCandidate(input,w,h,ctx,options={}){
 const {radius:r,k,R}=validate(input,w,h,options),{signal,reserve,reportProgress}=ctx;
 const plan=planIntegerColumns(w,h,r,options.budgetBytes??64*MIB);
 const fixed=options.yieldRows;
 const sliceMs=options.sliceMs??32;
 if(fixed!==undefined&&(!Number.isSafeInteger(fixed)||fixed<1))throw RangeError("Invalid rolling yield interval");
 if(!Number.isFinite(sliceMs)||sliceMs<1||sliceMs>1000)throw RangeError("Invalid rolling time slice");
 const releaseOutput=reserve(plan.outputBytes);let releaseScratch;
 try{
  releaseScratch=reserve(plan.scratchBytes);
  const out=new Uint8Array(plan.outputBytes);
  const ArrayType=plan.columnType==="uint32"?Uint32Array:Float64Array;
  const cols=new ArrayType(w),squares=new ArrayType(w);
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
