import {suggestCorners,processDocument} from './scanner-pipeline.mjs';
self.onmessage=async({data:m})=>{try{
 const start=performance.now(),data=new Uint8Array(m.buffer);
 if(m.type==='detect'){const r=await suggestCorners(data,m.w,m.h);self.postMessage({ok:true,result:r,ms:performance.now()-start});return;}
 const r=await processDocument(data,m.w,m.h,m.corners,m.mode,{confirmed:m.confirmed});let blob;
 if(r.png)blob=new Blob([r.png],{type:'image/png'});
 else{const canvas=new OffscreenCanvas(r.width,r.height),ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');for(let y=0;y<r.height;y+=64){const rows=Math.min(64,r.height-y),im=ctx.createImageData(r.width,rows);for(let i=0;i<r.width*rows;i++){const src=(y*r.width+i)*r.channels,j=i*4;if(r.channels===1){im.data[j]=im.data[j+1]=im.data[j+2]=r.pixels[src];im.data[j+3]=255;}else im.data.set(r.pixels.subarray(src,src+4),j);}ctx.putImageData(im,0,y);}blob=await canvas.convertToBlob({type:'image/png'});}
 self.postMessage({ok:true,blob,report:{mode:m.mode,width:r.width,height:r.height,estimatedBytes:r.estimatedBytes,outputBytes:blob.size,ms:performance.now()-start,note:'Estimated raster bytes only; native decode, canvas, PNG, browser and worker memory excluded.'}});
}catch(e){self.postMessage({ok:false,error:e.message??String(e)});}};
