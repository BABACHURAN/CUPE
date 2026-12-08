// Research codec selector, no external dependency. Only raw 8-bit gray/RGB,
// and exact 0/255 grayscale packing. Lossy mode is explicit and gray-only.
import {checkFaintBand} from './detail-guard.js';
import {encodePredictor,verifyPredictor} from '../png-predictor.js';
const MiB=1048576;
export const profiles=Object.freeze({
 high:{dpi:300,quality:.95,psnr:35,ssim:.98,minDetail:.90},
 balanced:{dpi:250,quality:.90,psnr:30,ssim:.95,minDetail:.80},
 maximum:{dpi:150,quality:.85,psnr:25,ssim:.90,minDetail:.65}
});
const check=(raw,w,h,c)=>{if(!(raw instanceof Blob)||![1,3].includes(c)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>20000||h>20000||raw.size!==w*h*c||raw.size>16*MiB)throw Error('raw-layout-budget');};
async function packedBinary(raw,w,h,signal){
 const row=Math.ceil(w/8),parts=[];let y=0;
 const rows=Math.max(1,Math.floor(256*1024/w));
 while(y<h){
  signal.throwIfAborted();const n=Math.min(rows,h-y),a=new Uint8Array(await raw.slice(y*w,(y+n)*w).arrayBuffer()),p=new Uint8Array(row*n);
  for(let r=0;r<n;r++)for(let x=0;x<w;x++){const v=a[r*w+x];if(v!==0&&v!==255)return null;if(v===255)p[r*row+(x>>3)]|=128>>(x&7);}
  parts.push(p);y+=n;
 }
 const packed=new Blob(parts);
 const compressed=await new Response(packed.stream().pipeThrough(new CompressionStream('deflate'))).blob();
 // Verify decompression and the expanded exact binary values. Bounded 2 MiB packed.
 const reader=compressed.stream().pipeThrough(new DecompressionStream('deflate')).getReader();const actual=new Uint8Array(packed.size);
 let n=0;try{for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;if(n+value.length>actual.length)throw Error('packed-expansion');actual.set(value,n);n+=value.length;}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(n!==actual.length)throw Error('packed-length');
 for(let y=0;y<h;y+=rows){signal.throwIfAborted();const count=Math.min(rows,h-y),a=new Uint8Array(await raw.slice(y*w,(y+count)*w).arrayBuffer());for(let r=0;r<count;r++)for(let x=0;x<w;x++)if(a[r*w+x]!==((actual[(y+r)*row+(x>>3)]&(128>>(x&7)))?255:0))throw Error('packed-pixel-mismatch');}
 return {blob:compressed,filter:'FlateDecode',width:w,height:h,colors:1,bits:1,codec:'packed-exact',exact:true,params:''};
}
// Check JPEG marker segments, component count and dimensions before embedding.
export function jpegFrame(bytes){
 if(!(bytes instanceof Uint8Array)||bytes[0]!==255||bytes[1]!==216)throw Error('jpeg-soi');
 let p=2,frame=null;
 while(p<bytes.length){if(bytes[p++]!==255)throw Error('jpeg-marker');while(bytes[p]===255)p++;const m=bytes[p++];
  if(m===0xd9||m===0xda)break;
  if(m===1||(m>=0xd0&&m<=0xd7))continue;
  const n=bytes[p]*256+bytes[p+1];if(!Number.isInteger(n)||n<2||p+n>bytes.length)throw Error('jpeg-segment');
  if([0xc0,0xc1,0xc2].includes(m)){if(frame||n<8||bytes[p+2]!==8)throw Error('jpeg-frame');frame={height:bytes[p+3]*256+bytes[p+4],width:bytes[p+5]*256+bytes[p+6],colors:bytes[p+7]};if(![1,3].includes(frame.colors)||n!==8+3*frame.colors)throw Error('jpeg-components');}
  p+=n;
 }
 if(!frame||!frame.width||!frame.height)throw Error('jpeg-no-frame');return frame;
}
function tileScore(a,b,n,sa,sb,saa,sbb,sab){
 const ma=sa/n,mb=sb/n,va=Math.max(0,saa/n-ma*ma),vb=Math.max(0,sbb/n-mb*mb),cov=sab/n-ma*mb;
 return ((2*ma*mb+6.5025)*(2*cov+58.5225))/((ma*ma+mb*mb+6.5025)*(va+vb+58.5225));
}
async function nativeJpeg(raw,w,h,pointsW,pointsH,mode,signal,ceiling,alternate=false){
 if(typeof OffscreenCanvas!=='function'||typeof createImageBitmap!=='function'||w*h>10001600)return {reason:'native-jpeg-unavailable-or-pixel-budget'};
 const profile=profiles[mode],tw=alternate?w:Math.min(w,Math.max(1,Math.round(pointsW*profile.dpi/72))),th=alternate?h:Math.min(h,Math.max(1,Math.round(pointsH*profile.dpi/72)));

 // Explicit conservative canvas allocation estimate; native decoder overhead unmeasured.
 if(4*(w*h+tw*th)+4*w*32>80*MiB)return {reason:'canvas-budget'};
 let full=new OffscreenCanvas(w,h),small=new OffscreenCanvas(tw,th),strip=null,bitmap=null;
 try{
  const ctx=full.getContext('2d',{alpha:false}),dst=small.getContext('2d',{alpha:false});if(!ctx||!dst)return {reason:'canvas-unavailable'};
  for(let y=0;y<h;y+=32){signal.throwIfAborted();const rows=Math.min(32,h-y),a=new Uint8Array(await raw.slice(y*w,(y+rows)*w).arrayBuffer()),im=ctx.createImageData(w,rows);for(let i=0;i<a.length;i++){const j=i*4;im.data[j]=im.data[j+1]=im.data[j+2]=a[i];im.data[j+3]=255;}ctx.putImageData(im,0,y);}
  dst.imageSmoothingEnabled=true;dst.imageSmoothingQuality='high';dst.drawImage(full,0,0,tw,th);full.width=full.height=1;
  signal.throwIfAborted();const blob=await small.convertToBlob({type:'image/jpeg',quality:profile.quality});small.width=small.height=1;
  if(blob.type!=='image/jpeg'||blob.size>=raw.size||blob.size>16*MiB)return {reason:'jpeg-not-smaller-or-unsupported'};
  if(!jpegSizeWorthTesting(blob.size,ceiling))return {reason:'size-first-reject',encodedBytes:blob.size,verificationSkipped:true};
  const frame=jpegFrame(new Uint8Array(await blob.arrayBuffer()));if(frame.width!==tw||frame.height!==th)throw Error('jpeg-dimensions');
  bitmap=await createImageBitmap(blob);if(bitmap.width!==tw||bitmap.height!==th)throw Error('jpeg-decode-dimensions');
  strip=new OffscreenCanvas(w,18);const sc=strip.getContext('2d',{alpha:false,willReadFrequently:true});if(!sc)return {reason:'verification-canvas-unavailable'};
  sc.imageSmoothingEnabled=true;sc.imageSmoothingQuality='high';
  let mse=0,ssim=0,tiles=0,minDetail=1,detailTiles=0,maxColorDelta=0,faintChecked=0;
  for(let y=0;y<h;y+=16){
   signal.throwIfAborted();const rows=Math.min(16,h-y),a=new Uint8Array(await raw.slice(y*w,(y+rows)*w).arrayBuffer());
   const top=Math.max(0,y-1),bottom=Math.min(h,y+rows+1),band=new Uint8Array(await raw.slice(top*w,bottom*w).arrayBuffer());
   sc.drawImage(bitmap,0,-top,w,h);const rgba=sc.getImageData(0,0,w,bottom-top).data;
   const g=checkFaintBand(band,rgba,w,bottom-top,y-top,rows);faintChecked+=g.checked;
   if(g.failed)return {reason:'faint-contrast-reject',encodedBytes:blob.size,metrics:{faintChecked,failed:g.failed,checkedRows:y+rows,scope:'partial faint-line diagnostic'}};
   const b=rgba.subarray((y-top)*w*4,(y-top+rows)*w*4);
   for(let x=0;x<w;x+=16){let sa=0,sb=0,saa=0,sbb=0,sab=0,n=0,min=255,max=0;
    for(let r=0;r<rows;r++)for(let xx=x;xx<Math.min(w,x+16);xx++){const i=r*w+xx,j=i*4,v=a[i],u=(b[j]+b[j+1]+b[j+2])/3;maxColorDelta=Math.max(maxColorDelta,Math.abs(b[j]-b[j+1]),Math.abs(b[j]-b[j+2]));mse+=(v-u)**2;sa+=v;sb+=u;saa+=v*v;sbb+=u*u;sab+=v*u;n++;min=Math.min(min,v);max=Math.max(max,v);}
    const s=tileScore(a,b,n,sa,sb,saa,sbb,sab);ssim+=s;tiles++;if(max-min>=20){detailTiles++;minDetail=Math.min(minDetail,s);}
    // Monotonic failures: a later tile cannot repair the minimum or accumulated squared error.
    if(minDetail<profile.minDetail||maxColorDelta>2||mse>w*h*255**2/10**(profile.psnr/10))return {reason:'early-quality-reject',encodedBytes:blob.size,metrics:{minDetailTileSsim:detailTiles?minDetail:null,maxColorDelta,checkedTiles:tiles,checkedRows:y+rows,scope:'partial scan; no final PSNR or SSIM claimed'}};
   }
  }
  const psnr=mse===0?null:10*Math.log10(255**2/(mse/(w*h))),meanSsim=ssim/tiles,metrics={psnr,meanTileSsim:meanSsim,minDetailTileSsim:detailTiles?minDetail:null,detailTiles,maxColorDelta,faintChecked,scope:'native source grid, browser-decoded JPEG, nonoverlapping 16x16 SSIM; not external PDF render'};
  const passed=(psnr===null||psnr>=profile.psnr)&&meanSsim>=profile.ssim+.003&&(!detailTiles||minDetail>=profile.minDetail)&&maxColorDelta<=2;
  if(!passed)return {reason:'local-quality-reject',encodedBytes:blob.size,metrics};
  return {candidate:{blob,filter:'DCTDecode',width:tw,height:th,colors:frame.colors,bits:8,codec:'native-jpeg-'+mode,exact:false,params:'',metrics},metrics};
 }finally{full.width=full.height=1;small.width=small.height=1;if(strip)strip.width=strip.height=1;bitmap?.close();}
}
// Same conservative dictionary-cost comparator used by v1; strict inequality preserves ties.
export function jpegSizeWorthTesting(bytes,ceiling){return Number.isSafeInteger(bytes)&&bytes>0&&bytes+64<ceiling;}
export async function selectImageCodec(raw,{width:w,height:h,colors=1,mode='adaptive-lossless',pointsW=595.2,pointsH=841.92,signal=new AbortController().signal,maxBytes=16*MiB}={}){
 check(raw,w,h,colors);if(!['adaptive-lossless','high','balanced','maximum'].includes(mode)||!Number.isFinite(pointsW)||pointsW<=0||!Number.isFinite(pointsH)||pointsH<=0||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>16*MiB)throw Error('codec-options');
 const start=performance.now(),attempts=[];let best=null;
 const cost=c=>c.blob.size+c.params.length+64; // conservative common image-dictionary allowance; caller checks actual object.
 const tryCandidate=c=>{if(c&&cost(c)<Math.min(raw.size,maxBytes,best?cost(best):Infinity))best=c;};
 const opts={width:w,height:h,colors,signal};
 const pack=colors===1?await packedBinary(raw,w,h,signal):null;
 if(colors===1)attempts.push({codec:'packed-exact',bytes:pack?.blob.size??null,reason:pack?null:'not-binary'});
 // Binary fast path: compare packed against plain; skip speculative predictors and JPEG.
 // A predictor might occasionally be smaller; quantify this tradeoff in the paired benchmark.
 const z=await encodePredictor(raw,{...opts,mode:'plain',maxOutputBytes:Math.min(raw.size,maxBytes)});
 if(z){if(!await verifyPredictor(raw,z,opts))throw Error('plain-verification');tryCandidate({blob:z.blob,filter:'FlateDecode',width:w,height:h,colors,bits:8,codec:'plain',exact:true,params:''});}attempts.push({codec:'plain',bytes:z?.blob.size??null});
 if(pack){tryCandidate(pack);signal.throwIfAborted();return {candidate:best,attempts,elapsedMs:performance.now()-start};}
 // At most one additional predictor arm, chosen by a bounded sample of rows.
 const sampleRows=Math.min(h,32),sample=raw.slice(0,w*colors*sampleRows),sampleOpts={width:w,height:sampleRows,colors,signal};
 const a=await encodePredictor(sample,{...sampleOpts,mode:'adaptive'}),s=await encodePredictor(sample,{...sampleOpts,mode:'sub'});
 const pred=(s&&a&&s.blob.size<a.blob.size)?'sub':'adaptive';
 const cap=Math.min(raw.size,maxBytes,best?cost(best):Infinity);
 if(cap>128){
  const v=await encodePredictor(raw,{...opts,mode:pred,maxOutputBytes:Math.floor(cap)});
  if(v){if(!await verifyPredictor(raw,v,opts))throw Error('predictor-verification');tryCandidate({blob:v.blob,filter:'FlateDecode',width:w,height:h,colors,bits:8,codec:pred,exact:true,params:' /DecodeParms << /Predictor 15 /Colors '+colors+' /BitsPerComponent 8 /Columns '+w+' >>'});}
  attempts.push({codec:pred,bytes:v?.blob.size??null});
 }
 if(colors===1){
  if(mode!=='adaptive-lossless'){
   const ceiling=()=>Math.min(raw.size,maxBytes,best?cost(best):Infinity);
   const record=(j,alternate)=>{if(j.candidate)tryCandidate(j.candidate);attempts.push({codec:'native-jpeg-'+mode,alternate,bytes:j.candidate?.blob.size??j.encodedBytes??null,reason:j.reason??null,verificationSkipped:j.verificationSkipped??false,metrics:j.metrics??null});};
   // Quality-first: one native-resolution attempt, never downsample implicitly.
   const j=await nativeJpeg(raw,w,h,pointsW,pointsH,mode,signal,ceiling(),true);record(j,true);
  }
 }
 signal.throwIfAborted();return {candidate:best,attempts,elapsedMs:performance.now()-start};
}
