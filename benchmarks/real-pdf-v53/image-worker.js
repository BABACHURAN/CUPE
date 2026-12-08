import {coalesceTones,deflateVerified,edgeToneLimits} from '../../src/pdf/v5/edge-tone.js';
import {residualLayers} from '../../src/pdf/v5/residual-layers.js';
import {exactPalette} from '../../src/pdf/v5/exact-palette.js';
import {segmentMrc} from '../../src/pdf/v4/mrc.js';
import {sameImageDict} from '../../src/pdf/v5/embedded.js';
const MiB=1048576;
const b64=a=>{let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s);};
const from64=s=>{if(typeof s!=='string'||s.length>Math.ceil(edgeToneLimits.rawBytes*4/3)+8)throw Error('encoded-budget');const x=atob(s),a=new Uint8Array(x.length);for(let i=0;i<x.length;i++)a[i]=x.charCodeAt(i);return a;};
async function inflate(a,n){const r=new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),out=new Uint8Array(n);let i=0;try{for(;;){const {done,value}=await r.read();if(done)break;if(i+value.length>n)throw Error('inflate-bound');out.set(value,i);i+=value.length;}}finally{await r.cancel().catch(()=>{});r.releaseLock();}if(i!==n)throw Error('inflate-length');return out;}
function jpegSafe(a,w,h,c){let p=2,frame=false;if(a[0]!==255||a[1]!==216)throw Error('jpeg-header');while(p<a.length){if(a[p++]!==255)throw Error('jpeg-marker');while(a[p]===255)p++;const marker=a[p++];if(marker===218||marker===217)break;const n=a[p]*256+a[p+1];if(n<2||p+n>a.length)throw Error('jpeg-segment');if(marker===225||marker===226||marker===238)throw Error('jpeg-color-or-orientation-metadata');if([192,193,194].includes(marker)){if(frame||a[p+2]!==8||a[p+3]*256+a[p+4]!==h||a[p+5]*256+a[p+6]!==w||a[p+7]!==c)throw Error('jpeg-frame');frame=true;}p+=n;}if(!frame)throw Error('jpeg-frame');}
async function decodeJpeg(a,w,h,c){jpegSafe(a,w,h,c);const bmp=await createImageBitmap(new Blob([a],{type:'image/jpeg'}),{imageOrientation:'none',colorSpaceConversion:'none',premultiplyAlpha:'none'});let canvas;try{if(bmp.width!==w||bmp.height!==h)throw Error('jpeg-dimensions');canvas=new OffscreenCanvas(w,Math.min(h,32));const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});if(!ctx)throw Error('canvas');const out=new Uint8Array(w*h*c);for(let y=0;y<h;y+=32){const rows=Math.min(32,h-y);ctx.drawImage(bmp,0,-y);const d=ctx.getImageData(0,0,w,rows).data;for(let i=0;i<w*rows;i++){const at=y*w*c+i*c;if(c===1){if(d[i*4]!==d[i*4+1]||d[i*4]!==d[i*4+2])throw Error('jpeg-gray-mismatch');out[at]=d[i*4];}else{out[at]=d[i*4];out[at+1]=d[i*4+1];out[at+2]=d[i*4+2];}}}return out;}finally{bmp.close();if(canvas)canvas.width=canvas.height=1;}}
self.onmessage=async({data:m})=>{
 try{
 const {spec,extracted,guarded,layered}=m,stream=extracted?.qpdf?.[1]?.[spec.id]?.stream;if(!stream||!sameImageDict(spec.dict,stream.dict))throw Error('object-dictionary-mismatch');
 const encoded=from64(stream.data),{w,h,c,filter}=spec,n=w*h*c;let raw;
 if(filter==='/FlateDecode')raw=await inflate(encoded,n);else if(filter==='/DCTDecode'){if(!guarded)throw Error('jpeg-opt-in');raw=await decodeJpeg(encoded,w,h,c);}else{if(encoded.length!==n)throw Error('raw-length');raw=encoded;}
 let best=null,attempts=[];const dict={...stream.dict,'/Filter':'/FlateDecode'};delete dict['/Length'];
 const offer=(blob,codec,metrics,d,cost)=>{attempts.push({codec,bytes:blob.size,estimatedCost:cost,metrics});if(cost+128<encoded.length&&cost<(best?.cost??Infinity))best={blob,codec,metrics,dict:d,cost};};
 const consider=async(pixels,codec,metrics)=>{const z=await deflateVerified(pixels);offer(z,codec,metrics,dict,z.size);};
 const palette=async(pixels,label,metrics)=>{if(dict['/Interpolate']===true)return;const p=exactPalette(pixels,w,h,c);if(!p)return;const z=await deflateVerified(p.packed),lookup=Array.from(p.palette,v=>v.toString(16).padStart(2,'0')).join('');const d={...dict,'/BitsPerComponent':p.bits,'/ColorSpace':['/Indexed',c===1?'/DeviceGray':'/DeviceRGB',p.colors-1,'b:'+lookup]};offer(z,label,{...metrics,paletteColors:p.colors,paletteBits:p.bits,explicitPaletteArrays:p.explicitArrayBytes},d,z.size+lookup.length+64);};
 await consider(raw,'exact-flate',{exact:filter!=='/DCTDecode'});await palette(raw,'exact-palette',{exact:filter!=='/DCTDecode'});
 // ELTC only with explicit opt-in. Avoid multi-attempt work when all samples are locked.
 if(guarded){const r=coalesceTones(raw,w,h,c,{error:2});if(r.metrics.changedSamples){await consider(r.pixels,'eltc-e2',r.metrics);await palette(r.pixels,'eltc-palette-e2',r.metrics);}else attempts.push({codec:'eltc-e2',reason:'no-unlocked-tone-change',metrics:r.metrics});}
 // V5.3 feasibility only: real decoded image, not yet embedded into the original PDF.
 if(guarded&&c===1&&w%2===0&&h%2===0){const mr=await segmentMrc(new Blob([raw]),w,h);if(mr.reason)attempts.push({codec:'mrc-feasibility',reason:mr.reason});else{const {background,foreground,...metrics}=mr;attempts.push({codec:'mrc-feasibility',bytes:background.byteLength+foreground.byteLength,metrics,reason:'layer-streams-only-not-selected'});}}
 if(layered&&c===1&&dict['/Interpolate']!==true){
  const block=[8,4,2].find(k=>w%k===0&&h%k===0);
  if(block){const layer=await residualLayers(raw,w,h,{error:2,block});if(layer.reason)attempts.push({codec:'erl-mrc',reason:layer.reason,maskFraction:layer.maskFraction??null});else{
    const bytes=layer.background.size+layer.foreground.size+layer.alpha.size,cost=bytes+1200;
    attempts.push({codec:'erl-mrc',bytes,estimatedCost:cost,metrics:layer.metrics});
    if(cost+128<encoded.length&&cost<(best?.cost??Infinity)){
     postMessage({ok:true,layers:layer,header:extracted.qpdf[0],decision:{id:spec.id,selected:'erl-mrc',sourceBytes:encoded.length,outputBytes:bytes,exact:layer.metrics.exact&&filter!=='/DCTDecode',attempts}});return;
    }
  }}else attempts.push({codec:'erl-mrc',reason:'alignment'});
 }
 if(!best){postMessage({ok:true,decision:{id:spec.id,selected:'original',sourceBytes:encoded.length,attempts}});return;}
 const z=new Uint8Array(await best.blob.arrayBuffer());
 postMessage({ok:true,object:{stream:{dict:best.dict,data:b64(z)}},header:extracted.qpdf[0],decision:{id:spec.id,selected:best.codec,sourceBytes:encoded.length,outputBytes:z.length,exact:best.codec.startsWith('exact-')&&filter!=='/DCTDecode',attempts}});
 }catch(e){postMessage({ok:false,error:String(e.message??e).slice(0,120)});}
};
