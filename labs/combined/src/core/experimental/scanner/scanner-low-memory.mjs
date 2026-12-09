import {planWarp,warpRows} from './document-geometry.mjs';
import {filterRows,planFilter} from './scan-filters.mjs';
import {runP32Bytes} from '../p32-driver.mjs';
import {createBudget} from '../bounded-runtime.mjs';
import {planOptimizedBlocks} from '../../../../benchmarks/competitive/build51-sauvola.js';
const MiB=1048576;
// Same interpolation and filter arithmetic as R15. Only change intermediate lifetimes.
export async function processDocumentLowMemory(data,w,h,corners,mode,{confirmed=false,signal,budgetBytes=192*MiB}={}){
 if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<2||h<2||w*h>16*MiB||data.length!==w*h*4)throw RangeError('Invalid RGBA raster');
 if(!confirmed)throw Error('Confirm corners before processing');
 if(!['original','magic-color','grayscale','fine-text','p32'].includes(mode))throw RangeError('Unknown filter');
 signal?.throwIfAborted();
 const p=planWarp(w,h,corners,{channels:4}),n=p.width*p.height,color=mode==='original'||mode==='magic-color',channels=color?4:1;
 const extra=mode==='p32'?3*(2*(Math.ceil(p.width/8)+1)*p.height+65536)+planOptimizedBlocks(p.width,p.height,1).trackedBytes:mode==='original'?0:planFilter(p.width,p.height,channels,mode).trackedBytes;
 // Reserve input, one destination raster, plus the larger of the two stage estimates.
 // P32 estimate includes conservative encoded-output allowance; native memory is excluded.
 const estimatedBytes=data.byteLength+n*channels+Math.max(p.maxBlockBytes,extra);
 const budget=createBudget(budgetBytes),lease=budget.reserve(estimatedBytes);
 try{
  const pixels=new Uint8Array(n*channels);
  for await(const b of warpRows(data,w,h,corners,{channels:4,width:p.width,height:p.height,signal})){
   if(color)pixels.set(b.data,b.y*p.rowBytes);
   else for(let i=0,j=b.y*p.width;i<b.data.length;i+=4,j++)pixels[j]=(77*b.data[i]+150*b.data[i+1]+29*b.data[i+2]+128)>>8;
  }
  signal?.throwIfAborted();
  if(mode==='p32'){const png=await runP32Bytes({gray:pixels,w:p.width,h:p.height},{signal});return {width:p.width,height:p.height,channels,png,estimatedBytes};}
  // filterRows computes the entire illumination field before yielding its first band.
  // Each output pixel then depends only on that pixel's original value and the field.
  // Consuming in order permits replacing completed bands without altering future reads.
  if(mode!=='original')for await(const b of filterRows(pixels,p.width,p.height,channels,mode,{signal}))pixels.set(b.data,b.y*p.width*channels);
  signal?.throwIfAborted();return {width:p.width,height:p.height,channels,pixels,estimatedBytes};
 }finally{lease.release();budget.close();}
}
