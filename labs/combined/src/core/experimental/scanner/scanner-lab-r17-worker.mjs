import {detectLines} from './smart-crop.js';
import {suggestCorners,processDocument} from './scanner-pipeline.mjs';
import {processDocumentLowMemory} from './scanner-low-memory.mjs';
self.onmessage=async({data:m})=>{try{
 const start=performance.now(),data=new Uint8Array(m.buffer);
 if(m.type==='detect'){const mode=m.cropMode||'auto';let r=detectLines(data,m.w,m.h,{mode});if(!r.corners&&mode==='auto')r=await suggestCorners(data,m.w,m.h);self.postMessage({ok:true,result:r,ms:performance.now()-start});return;}
 if(!['R15','R16'].includes(m.engine))throw Error('Unknown engine');
 const fn=m.engine==='R16'?processDocumentLowMemory:processDocument,r=await fn(data,m.w,m.h,m.corners,m.mode,{confirmed:m.confirmed});
 const processMs=performance.now()-start,encodeStart=performance.now();let blob;
 if(r.png)blob=new Blob([r.png],{type:'image/png'});
 else{
  if(typeof OffscreenCanvas!=='function')throw Error('OffscreenCanvas unavailable; no silent export fallback');
  const canvas=new OffscreenCanvas(r.width,r.height),ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
  for(let y=0;y<r.height;y+=64){const rows=Math.min(64,r.height-y),im=ctx.createImageData(r.width,rows),offset=y*r.width;
   if(r.channels===4)im.data.set(r.pixels.subarray(offset*4,(offset+rows*r.width)*4));
   else for(let i=0;i<r.width*rows;i++){const v=r.pixels[offset+i],j=i*4;im.data[j]=im.data[j+1]=im.data[j+2]=v;im.data[j+3]=255;}
   ctx.putImageData(im,0,y);
  }
  blob=await canvas.convertToBlob({type:'image/png'});
 }
 self.postMessage({ok:true,blob,report:{engine:m.engine,mode:m.mode,width:r.width,height:r.height,estimatedBytes:r.estimatedBytes,outputBytes:blob.size,processMs,exportMs:performance.now()-encodeStart,workerMs:performance.now()-start,note:'P32 process includes PNG encoding. Other modes encode in export phase. Estimated raster bytes only; native decode, canvas, browser and worker overhead excluded. Actual PSS requires external monitor.'}});
}catch(e){self.postMessage({ok:false,error:e.message??String(e)});}};
