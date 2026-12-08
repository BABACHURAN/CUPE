import {monoCandidates} from '../../src/pdf/v5/mono-select.js';
import {decodeFaxSamples} from '../../src/pdf/v5/mono-embedded.js';
import {coalesceTones,deflateVerified,edgeToneLimits} from '../../src/pdf/v5/edge-tone.js';
import {encodePredictor,verifyPredictor} from '../../src/pdf/png-predictor.js';
import {spatialTone} from '../../src/pdf/v5/spatial-tone.js';
import {residualLayers} from '../../src/pdf/v5/residual-layers.js';
import {exactPalette} from '../../src/pdf/v5/exact-palette.js';
import {segmentMrc} from '../../src/pdf/v4/mrc.js';
import {sameImageDict} from '../../src/pdf/v5/embedded.js';
const MiB=1048576;
const b64=a=>{let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s);};
const from64=s=>{if(typeof s!=='string'||s.length>Math.ceil(edgeToneLimits.rawBytes*4/3)+8)throw Error('encoded-budget');const x=atob(s),a=new Uint8Array(x.length);for(let i=0;i<x.length;i++)a[i]=x.charCodeAt(i);return a;};
async function inflate(a,n){const r=new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),out=new Uint8Array(n);let i=0;try{for(;;){const {done,value}=await r.read();if(done)break;if(i+value.length>n)throw Error('inflate-bound');out.set(value,i);i+=value.length;}}finally{await r.cancel().catch(()=>{});r.releaseLock();}if(i!==n)throw Error('inflate-length');return out;}
function decodePngRows(a,w,h,c){const stride=w*c,out=new Uint8Array(stride*h);if(a.length!==(stride+1)*h)throw Error('png-row-length');for(let y=0;y<h;y++){const tag=a[y*(stride+1)];if(tag>4)throw Error('png-filter');for(let x=0;x<stride;x++){const j=y*stride+x,l=x>=c?out[j-c]:0,u=y?out[j-stride]:0,ul=y&&x>=c?out[j-stride-c]:0;let pred=0;if(tag===1)pred=l;else if(tag===2)pred=u;else if(tag===3)pred=(l+u)>>1;else if(tag===4){const p=l+u-ul,pa=Math.abs(p-l),pb=Math.abs(p-u),pc=Math.abs(p-ul);pred=pa<=pb&&pa<=pc?l:pb<=pc?u:ul;}out[j]=(a[y*(stride+1)+1+x]+pred)&255;}}return out;}
function jpegSafe(a,w,h,c){let p=2,frame=false;if(a[0]!==255||a[1]!==216)throw Error('jpeg-header');while(p<a.length){if(a[p++]!==255)throw Error('jpeg-marker');while(a[p]===255)p++;const marker=a[p++];if(marker===218||marker===217)break;const n=a[p]*256+a[p+1];if(n<2||p+n>a.length)throw Error('jpeg-segment');if(marker===225||marker===226||marker===238)throw Error('jpeg-color-or-orientation-metadata');if([192,193,194].includes(marker)){if(frame||a[p+2]!==8||a[p+3]*256+a[p+4]!==h||a[p+5]*256+a[p+6]!==w||a[p+7]!==c)throw Error('jpeg-frame');frame=true;}p+=n;}if(!frame)throw Error('jpeg-frame');}
async function decodeJpeg(a,w,h,c){jpegSafe(a,w,h,c);const bmp=await createImageBitmap(new Blob([a],{type:'image/jpeg'}),{imageOrientation:'none',colorSpaceConversion:'none',premultiplyAlpha:'none'});let canvas;try{if(bmp.width!==w||bmp.height!==h)throw Error('jpeg-dimensions');canvas=new OffscreenCanvas(w,Math.min(h,32));const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});if(!ctx)throw Error('canvas');const out=new Uint8Array(w*h*c);for(let y=0;y<h;y+=32){const rows=Math.min(32,h-y);ctx.drawImage(bmp,0,-y);const d=ctx.getImageData(0,0,w,rows).data;for(let i=0;i<w*rows;i++){const at=y*w*c+i*c;if(c===1){if(d[i*4]!==d[i*4+1]||d[i*4]!==d[i*4+2])throw Error('jpeg-gray-mismatch');out[at]=d[i*4];}else{out[at]=d[i*4];out[at+1]=d[i*4+1];out[at+2]=d[i*4+2];}}}return out;}finally{bmp.close();if(canvas)canvas.width=canvas.height=1;}}
self.onmessage=async({data:m})=>{
 try{
 const {spec,extracted,guarded,layered}=m,stream=extracted?.qpdf?.[1]?.[spec.id]?.stream;if(!stream||!sameImageDict(spec.dict,stream.dict))throw Error('object-dictionary-mismatch');
 const encoded=from64(stream.data),{w,h,c,filter}=spec,n=w*h*c;let raw;
 if(spec.bits===1){
  const stride=Math.ceil(w/8),size=stride*h;let p;
  if(filter==='/CCITTFaxDecode')p=decodeFaxSamples(encoded,spec);
  else if(filter==='/FlateDecode'){if(spec.predictor===15)p=decodePngRows(await inflate(encoded,size+h),stride,h,1);else p=await inflate(encoded,size);}
  else{if(encoded.length!==size)throw Error('packed-length');p=encoded;}
  const r=await monoCandidates(p,w,h,1),attempts=r.attempts;
  const dict={...stream.dict,'/Filter':r.filter};delete dict['/Length'];delete dict['/DecodeParms'];
  if(r.filter==='/CCITTFaxDecode')dict['/DecodeParms']={'/K':-1,'/Columns':w,'/Rows':h,'/BlackIs1':false};
  const estimated=r.blob.size+JSON.stringify(dict).length;
  if(estimated+128>=encoded.length+JSON.stringify(stream.dict).length){postMessage({ok:true,decision:{id:spec.id,selected:'original',sourceBytes:encoded.length,attempts}});return;}
  const z=new Uint8Array(await r.blob.arrayBuffer());
  postMessage({ok:true,object:{stream:{dict,data:b64(z)}},header:extracted.qpdf[0],decision:{id:spec.id,selected:r.codec,sourceBytes:encoded.length,outputBytes:z.length,exact:true,attempts}});return;
 }

 if(filter==='/FlateDecode'){if(spec.predictor===15){const predicted=await inflate(encoded,n+h);raw=decodePngRows(predicted,w,h,c);}else raw=await inflate(encoded,n);}else if(filter==='/DCTDecode'){if(!guarded)throw Error('jpeg-opt-in');raw=await decodeJpeg(encoded,w,h,c);}else{if(encoded.length!==n)throw Error('raw-length');raw=encoded;}
 let best=null,attempts=[];const dict={...stream.dict,'/Filter':'/FlateDecode'};delete dict['/Length'];delete dict['/DecodeParms'];
 const offer=(blob,codec,metrics,d,cost)=>{attempts.push({codec,bytes:blob.size,estimatedCost:cost,metrics});if(cost+128<encoded.length&&cost<(best?.cost??Infinity))best={blob,codec,metrics,dict:d,cost};};
 const consider=async(pixels,codec,metrics)=>{const z=await deflateVerified(pixels);offer(z,codec,metrics,dict,z.size);};
 const predictor=async(pixels,codec,metrics)=>{if(encoded.length<256)return;const rawBlob=new Blob([pixels]);const opts={width:w,height:h,colors:c};const cap=Math.min(encoded.length-128,best?.cost??Infinity,8*MiB);if(cap<128)return;const p=await encodePredictor(rawBlob,{...opts,mode:'adaptive',maxOutputBytes:Math.floor(cap)});if(!p)return;if(!await verifyPredictor(rawBlob,p,opts))throw Error('predictor-roundtrip');const d={...dict,'/DecodeParms':{'/Predictor':15,'/Colors':c,'/BitsPerComponent':8,'/Columns':w}};offer(p.blob,codec,{...metrics,filters:p.filters},d,p.blob.size+64);};
 const palette=async(pixels,label,metrics)=>{if(dict['/Interpolate']===true)return;const p=exactPalette(pixels,w,h,c);if(!p)return;const z=await deflateVerified(p.packed),lookup=Array.from(p.palette,v=>v.toString(16).padStart(2,'0')).join('');const d={...dict,'/BitsPerComponent':p.bits,'/ColorSpace':['/Indexed',c===1?'/DeviceGray':'/DeviceRGB',p.colors-1,'b:'+lookup]};offer(z,label,{...metrics,paletteColors:p.colors,paletteBits:p.bits,explicitPaletteArrays:p.explicitArrayBytes},d,z.size+lookup.length+64);};
 await consider(raw,'exact-flate',{exact:filter!=='/DCTDecode'});await palette(raw,'exact-palette',{exact:filter!=='/DCTDecode'});await predictor(raw,'exact-predictor',{exact:filter!=='/DCTDecode'});
 // ELTC only with explicit opt-in. Avoid multi-attempt work when all samples are locked.
 if(guarded){const r=coalesceTones(raw,w,h,c,{error:2});if(r.metrics.changedSamples){await consider(r.pixels,'eltc-e2',r.metrics);await palette(r.pixels,'eltc-palette-e2',r.metrics);await predictor(r.pixels,'eltc-predictor-e2',r.metrics);}else attempts.push({codec:'eltc-e2',reason:'no-unlocked-tone-change',metrics:r.metrics});}
 // V5.3 feasibility only: real decoded image, not yet embedded into the original PDF.
 if(guarded&&c===1&&w%2===0&&h%2===0){const mr=await segmentMrc(new Blob([raw]),w,h);if(mr.reason)attempts.push({codec:'mrc-feasibility',reason:mr.reason});else{const {background,foreground,...metrics}=mr;attempts.push({codec:'mrc-feasibility',bytes:background.byteLength+foreground.byteLength,metrics,reason:'layer-streams-only-not-selected'});}}
 if(layered){
  const r=spatialTone(raw,w,h,c,{error:2});if(r.metrics.changedSamples){await consider(r.pixels,'spatial-tone-e2',r.metrics);await palette(r.pixels,'spatial-palette-e2',r.metrics);await predictor(r.pixels,'spatial-predictor-e2',r.metrics);}else attempts.push({codec:'spatial-tone-e2',reason:'no-unlocked-tone-change',metrics:r.metrics});
  if(c===1){const block=[8,4,2].find(k=>w%k===0&&h%k===0);if(block){const layer=await residualLayers(raw,w,h,{error:2,block,fusedOnly:true});if(layer.reason)attempts.push({codec:'erl-fused',reason:layer.reason});else if(layer.metrics.changedSamples){await consider(layer.pixels,'erl-fused',layer.metrics);await predictor(layer.pixels,'erl-fused-predictor',layer.metrics);await palette(layer.pixels,'erl-fused-palette',layer.metrics);}else attempts.push({codec:'erl-fused',reason:'sample-identical-use-exact-codecs',metrics:layer.metrics});}}
  // Deliberately no Form/multi-layer output: V5.3 failed scaled renderer parity.
 }
 if(!best){postMessage({ok:true,decision:{id:spec.id,selected:'original',sourceBytes:encoded.length,attempts}});return;}
 const z=new Uint8Array(await best.blob.arrayBuffer());
 postMessage({ok:true,object:{stream:{dict:best.dict,data:b64(z)}},header:extracted.qpdf[0],decision:{id:spec.id,selected:best.codec,sourceBytes:encoded.length,outputBytes:z.length,exact:best.codec.startsWith('exact-')&&filter!=='/DCTDecode',attempts}});
 }catch(e){postMessage({ok:false,error:String(e.message??e).slice(0,120)});}
};
