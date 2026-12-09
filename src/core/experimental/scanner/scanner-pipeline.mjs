import {detectDocument,planWarp,warpRows} from './document-geometry.mjs';
import {filterRows,planFilter} from './scan-filters.mjs';
import {runP32Bytes} from '../p32-driver.mjs';
const MAX=16*1048576;
function validate(data,w,h){if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<2||h<2||w*h>MAX||data.length!==w*h*4)throw RangeError('Invalid RGBA raster');}
export async function suggestCorners(data,w,h,{signal}={}){validate(data,w,h);const scale=Math.max(1,Math.ceil(Math.max(w,h)/512)),pw=Math.ceil(w/scale),ph=Math.ceil(h/scale),gray=new Uint8Array(pw*ph);for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){const i=(Math.min(h-1,y*scale)*w+Math.min(w-1,x*scale))*4;gray[y*pw+x]=(77*data[i]+150*data[i+1]+29*data[i+2]+128)>>8;}const result=await detectDocument(gray,pw,ph,{signal});return {...result,corners:result.corners?.map(([x,y])=>[Math.min(w-1,x*scale),Math.min(h-1,y*scale)])??null};}
// Confirmation must come from caller. Output raster remains caller-owned.
// This adapter deliberately uses full cropped raster for local illumination/P32;
// it is not a zero-copy streaming pipeline or a physical memory cap.
export async function processDocument(data,w,h,corners,mode,{confirmed=false,signal,budgetBytes=192*1048576}={}){
 validate(data,w,h);if(!confirmed)throw Error('Confirm corners before processing');if(!['original','magic-color','grayscale','fine-text','p32'].includes(mode))throw RangeError('Unknown filter');signal?.throwIfAborted();
 const p=planWarp(w,h,corners,{channels:4}),n=p.width*p.height;
 const channels=mode==='original'||mode==='magic-color'?4:1;
 const filterPlan=mode==='p32'?null:planFilter(p.width,p.height,4,mode);
 const estimatedBytes=data.byteLength+4*n+channels*n+(mode==='p32'?3*(Math.ceil(p.width/8)+1)*p.height+262144:filterPlan.trackedBytes)+p.maxBlockBytes;
 if(!Number.isSafeInteger(budgetBytes)||estimatedBytes>budgetBytes)throw RangeError('Estimated raster budget exceeded');
 const cropped=new Uint8Array(4*n);for await(const b of warpRows(data,w,h,corners,{channels:4,width:p.width,height:p.height,signal}))cropped.set(b.data,b.y*p.rowBytes);
 if(mode==='p32'){const gray=new Uint8Array(n);for(let i=0;i<n;i++){if((i&65535)===0)signal?.throwIfAborted();gray[i]=(77*cropped[4*i]+150*cropped[4*i+1]+29*cropped[4*i+2]+128)>>8;}const png=await runP32Bytes({gray,w:p.width,h:p.height},{signal});return {width:p.width,height:p.height,channels:1,png,estimatedBytes};}
 const pixels=new Uint8Array(n*channels);for await(const b of filterRows(cropped,p.width,p.height,4,mode,{signal}))pixels.set(b.data,b.y*p.width*channels);return {width:p.width,height:p.height,channels,pixels,estimatedBytes};
}
