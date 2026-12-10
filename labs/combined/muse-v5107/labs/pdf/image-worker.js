// CUPE V5.10.4 + V5.10.5 — General PDF image worker (DEFAULT pipeline).
// V5.10.4: adaptive codec selection. A cheap sampled content analysis
// (content-analysis.js) gates every attempt: predictor only on smooth
// images, palette only on flat small-palette images, ELTC / spatial-tone /
// ERL / MRC only in the layered RESEARCH profile and only when the gate
// passes. The lossy modules are NOT deleted; they are research-only and
// never run in the exact/guarded default profiles.
// V5.10.5: real JPEG/DCT path (jpeg.js, pure JS, Node + browser). Lossless
// profile: decode JPEG -> exact-Flate fallback only, original DCT stream
// preserved unless the Flate replacement is smaller. Balanced: + JPEG
// recompression (q85) and guarded 2x resize (photo-like only, via the
// conservative resizeCandidate; text/handwriting never resized).
// Extreme: stronger (q60, 4:2:0, resize floor 150 DPI, optional grayscale
// ONLY with explicit allowGrayscale). JPEG replacements are accepted only
// with a decoded-PSNR >= profile floor AND >128 bytes smaller. Colour is
// never silently dropped to grayscale in lossless/balanced.
import {monoCandidates} from '../../src/pdf/v5/mono-select.js';
import {decodeFaxSamples} from '../../src/pdf/v5/mono-embedded.js';
import {coalesceTones,deflateVerified,edgeToneLimits} from '../../src/pdf/v5/edge-tone.js';
import {encodePredictor,verifyPredictor} from '../../src/pdf/png-predictor.js';
import {spatialTone} from '../../src/pdf/v5/spatial-tone.js';
import {residualLayers} from '../../src/pdf/v5/residual-layers.js';
import {exactPalette} from '../../src/pdf/v5/exact-palette.js';
import {segmentMrc} from '../../src/pdf/v4/mrc.js';
import {sameImageDict} from '../../src/pdf/v5/embedded.js';
import {analyzeContent,decideCodecs,psnrDb,rgbToLuma,grayRgbPsnrDb,contentThresholds} from '../../src/pdf/v5/content-analysis.js';
import {decodeJpeg,encodeJpeg} from '../../src/pdf/v5/jpeg.js';
import {resizeCandidate} from '../../src/pdf/v5/resolution.js';
const MiB=1048576;
// V5.10.7 (bug 7): the local helpers take an optional signal and check it
// per chunk/row so an abort lands mid-decode instead of after the whole
// image. Callers pass the per-job signal; the default (no signal) keeps
// the old never-aborting behaviour for direct unit use.
const b64=(a,signal)=>{let s='';for(let i=0;i<a.length;i+=16384){if((i&16383)===0)signal?.throwIfAborted();s+=String.fromCharCode(...a.subarray(i,i+16384));}return btoa(s);};
const from64=(s,signal)=>{if(typeof s!=='string'||s.length>Math.ceil(edgeToneLimits.rawBytes*4/3)+8)throw Error('encoded-budget');const x=atob(s),a=new Uint8Array(x.length);for(let i=0;i<x.length;i++){if((i&16383)===0)signal?.throwIfAborted();a[i]=x.charCodeAt(i);}return a;};
async function inflate(a,n,signal){const r=new Blob([a]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),out=new Uint8Array(n);let i=0;try{for(;;){signal?.throwIfAborted();const {done,value}=await r.read();if(done)break;if(i+value.length>n)throw Error('inflate-bound');out.set(value,i);i+=value.length;}}finally{await r.cancel().catch(()=>{});r.releaseLock();}if(i!==n)throw Error('inflate-length');return out;}
function decodePngRows(a,w,h,c,signal){const stride=w*c,out=new Uint8Array(stride*h);if(a.length!==(stride+1)*h)throw Error('png-row-length');for(let y=0;y<h;y++){if((y&63)===0)signal?.throwIfAborted();const tag=a[y*(stride+1)];if(tag>4)throw Error('png-filter');for(let x=0;x<stride;x++){const j=y*stride+x,l=x>=c?out[j-c]:0,u=y?out[j-stride]:0,ul=y&&x>=c?out[j-stride-c]:0;let pred=0;if(tag===1)pred=l;else if(tag===2)pred=u;else if(tag===3)pred=(l+u)>>1;else if(tag===4){const p=l+u-ul,pa=Math.abs(p-l),pb=Math.abs(p-u),pc=Math.abs(p-ul);pred=pa<=pb&&pa<=pc?l:pb<=pc?u:ul;}out[j]=(a[y*(stride+1)+1+x]+pred)&255;}}return out;}
// JPEG profiles: explicit quality trade-offs. Lossless never re-encodes
// JPEG, never resizes, never converts colour to grayscale.
const JPEG_PROFILES=Object.freeze({
 lossless:{recompress:false,resize:false,quality:0,psnrFloor:Infinity,grayscale:false},
 balanced:{recompress:true,resize:true,quality:85,psnrFloor:40,resizeMinDpi:200,grayscale:false},
 extreme:{recompress:true,resize:true,quality:60,psnrFloor:32,resizeMinDpi:150,grayscale:false},
});
// V5.10.7 (bug 7): cancellation. The orchestrator posts {type:'abort'};
 // the worker aborts its local controller, so every signal-checked codec
 // (per row/block) stops within milliseconds instead of running to
 // completion behind worker.terminate(). decodeJpeg and decodeFaxSamples
 // take no signal; their cancellation point is the boundary check after
 // each returns. One worker handles one image, so the controller is
 // replaced per job; an abort reply is {ok:false,aborted:true} so the
 // orchestrator cancels the run instead of recording an 'original'.
let abortCtl=new AbortController();
self.onmessage=async({data})=>{
 const jobId=data?.id;
 const m=data?.payload??data;
 const reply=(res,transfer=[])=>postMessage(jobId!==undefined?{id:jobId,ok:res.ok,value:res,error:res.error}:res,transfer);
 if(m?.type==='abort'){abortCtl.abort();reply({ok:false,aborted:true,error:'aborted'});return;}
 abortCtl=new AbortController();const signal=abortCtl.signal;
 try{
 const {spec,extracted,profile='exact',jpegProfile='lossless',allowGrayscale=false}=m;
 const guarded=profile!=='exact',layered=profile==='layered';
 const jp=JPEG_PROFILES[jpegProfile]??JPEG_PROFILES.lossless;
 const stream=m.binaryStream??extracted?.qpdf?.[1]?.[spec.id]?.stream;if(!stream||!sameImageDict(spec.dict,stream.dict))throw Error('object-dictionary-mismatch');
 const header=m.binaryStream?m.header:extracted.qpdf[0];
 const encoded=m.binaryStream?(stream.bytes instanceof ArrayBuffer?new Uint8Array(stream.bytes):null):from64(stream.data,signal);if(!encoded||encoded.byteLength>edgeToneLimits.rawBytes)throw Error('encoded-budget');
 const {w,h,c,filter}=spec,n=w*h*c;let raw,jpegInfo=null;
 if(spec.bits===1){
  const stride=Math.ceil(w/8),size=stride*h;let p;
  if(filter==='/CCITTFaxDecode')p=decodeFaxSamples(encoded,spec);
  else if(filter==='/FlateDecode'){if(spec.predictor===15)p=decodePngRows(await inflate(encoded,size+h,signal),stride,h,1,signal);else p=await inflate(encoded,size,signal);}
  else{if(encoded.length!==size)throw Error('packed-length');p=encoded;}
  signal.throwIfAborted();
  const r=await monoCandidates(p,w,h,1,{signal}),attempts=r.attempts;
  const dict={...stream.dict,'/Filter':r.filter};delete dict['/Length'];delete dict['/DecodeParms'];
  if(r.filter==='/CCITTFaxDecode')dict['/DecodeParms']={'/K':-1,'/Columns':w,'/Rows':h,'/BlackIs1':false};
  const estimated=r.blob.size+JSON.stringify(dict).length;
  if(estimated+128>=encoded.length+JSON.stringify(stream.dict).length){reply({ok:true,decision:{id:spec.id,selected:'original',sourceBytes:encoded.length,attempts}});return;}
  const z=new Uint8Array(await r.blob.arrayBuffer());
  const decision={id:spec.id,selected:r.codec,sourceBytes:encoded.length,outputBytes:z.length,exact:true,attempts};
  if(m.returnBinary)reply({ok:true,binary:{dict,bytes:z.buffer},header,decision},[z.buffer]);
  else reply({ok:true,object:{stream:{dict,data:b64(z,signal)}},header,decision});return;
 }
 if(filter==='/FlateDecode'){if(spec.predictor===15){const predicted=await inflate(encoded,n+h,signal);raw=decodePngRows(predicted,w,h,c,signal);}else raw=await inflate(encoded,n,signal);}
 else if(filter==='/DCTDecode'){const d=decodeJpeg(encoded);signal.throwIfAborted();if(d.width!==w||d.height!==h||d.colors!==c)throw Error('jpeg-dimensions');raw=d.pixels;jpegInfo={sampling:d.sampling,sourceBytes:encoded.length};}
 else{if(encoded.length!==n)throw Error('raw-length');raw=encoded;}
 // V5.10.4: one cheap analysis gates all further attempts.
 // V5.10.7 (bug 6): images over the 4 M-pixel / 8 MiB analysis cap used to
 // fail the WHOLE encode (content-analysis-layout -> original), even though
 // exact-flate needs no analysis at all. Fall back to exact-only (no
 // gating, no predictor/palette/lossy/JPEG) while the decoded size stays
 // bounded (<=32 MiB); above that the error propagates and the image is
 // kept as original with an explicit reason.
 let content,gate,oversizeExactOnly=false;
 try{content=analyzeContent(raw,w,h,c);gate=decideCodecs(content);}
 catch(e){if(String(e?.message??e)!=='content-analysis-layout'||raw.length>32*MiB)throw e;oversizeExactOnly=true;content={sampledPixels:0,sampledFraction:0,lockedFraction:1,meanAbsDiff:Infinity,flatFraction:0,entropyBits:0,uniqueSampled:0,uniqueCapped:true,oversizeExactOnly:true};gate={tryPredictor:false,tryLossy:false,tryPalette:false,reasons:{predictor:'oversize-exact-only',lossy:'oversize-exact-only',palette:'oversize-exact-only'}};}
 let best=null;const attempts=[{codec:'content-analysis',metrics:content,gate:gate.reasons}];
 if(oversizeExactOnly)attempts.push({codec:'content-analysis',reason:'oversize-layout-exact-only',metrics:content});
 const dict={...stream.dict,'/Filter':'/FlateDecode'};delete dict['/Length'];delete dict['/DecodeParms'];
 const offer=(blob,codec,metrics,d,cost,extra={})=>{attempts.push({codec,bytes:blob.size,estimatedCost:cost,metrics,...extra});if(cost+128<encoded.length&&cost<(best?.cost??Infinity))best={blob,codec,metrics,dict:d,cost,...extra};};
 // Guarded resize (V5.10.5 Balanced/Extreme only): photo-like content only
 // (lockedFraction < 0.5 — text/handwriting never resized), via the
 // conservative resizeCandidate (2x, reconstruction-error bounded).
 // spec.mediaW/mediaH (displayed size in points) must be supplied by the
 // orchestrator; without them resize is skipped, never guessed.
 let workPixels=raw,workW=w,workH=h,resizeInfo=null;
 if(jp.resize&&spec.mediaW&&spec.mediaH&&content.lockedFraction<contentThresholds.jpegResizeMaxLockedFraction){
  const r=resizeCandidate(raw,w,h,c,spec.mediaW,spec.mediaH,{minDpi:jp.resizeMinDpi});
  if(r.pixels&&r.metrics.psnr!==null&&r.metrics.psnr>=jp.psnrFloor){workPixels=r.pixels;workW=r.width;workH=r.height;resizeInfo={from:[w,h],to:[r.width,r.height],dpi:r.metrics.dpi,targetDpi:r.metrics.targetDpi,psnr:r.metrics.psnr};}
  else attempts.push({codec:'resize-guarded',reason:r.reason??('psnr-below-floor'),metrics:r.metrics??null});
 }else if(jp.resize){
  attempts.push({codec:'resize-guarded',reason:!spec.mediaW?'no-displayed-size':(content.lockedFraction>=contentThresholds.jpegResizeMaxLockedFraction?'text-like-locked-fraction':'skipped')});
 }
 // A resize changes the content: re-gate the attempts on the resized pixels.
 if(resizeInfo){const contentW=analyzeContent(workPixels,workW,workH,c);gate=decideCodecs(contentW);attempts.push({codec:'content-analysis-resized',metrics:contentW,gate:gate.reasons});}
 // Exact attempts on the (possibly resized) pixels. A resized image's
 // dict must carry the new dimensions; the worker reports them so the
 // orchestrator can verify geometry before patching.
 const workDict=resizeInfo?{...dict,'/Width':workW,'/Height':workH}:dict;
 const considerW=async(pixels,codec,metrics)=>{const z=await deflateVerified(pixels,signal);offer(z,codec,metrics,workDict,z.size);};
 const predictorW=async(pixels,codec,metrics)=>{if(encoded.length<256)return;const rawBlob=new Blob([pixels]);const opts={width:workW,height:workH,colors:c};const cap=Math.min(encoded.length-128,best?.cost??Infinity,8*MiB);if(cap<128)return;const p=await encodePredictor(rawBlob,{...opts,mode:'adaptive',maxOutputBytes:Math.floor(cap),signal});if(!p)return;if(!await verifyPredictor(rawBlob,p,{...opts,signal}))throw Error('predictor-roundtrip');const d={...workDict,'/DecodeParms':{'/Predictor':15,'/Colors':c,'/BitsPerComponent':8,'/Columns':workW}};offer(p.blob,codec,{...metrics,filters:p.filters},d,p.blob.size+64);};
 const palette=async(pixels,label,metrics)=>{if(workDict['/Interpolate']===true)return;const p=exactPalette(pixels,workW,workH,c);if(!p)return;const z=await deflateVerified(p.packed,signal),lookup=Array.from(p.palette,v=>v.toString(16).padStart(2,'0')).join('');const d={...workDict,'/BitsPerComponent':p.bits,'/ColorSpace':['/Indexed',c===1?'/DeviceGray':'/DeviceRGB',p.colors-1,'b:'+lookup]};offer(z,label,{...metrics,paletteColors:p.colors,paletteBits:p.bits,explicitPaletteArrays:p.explicitArrayBytes},d,z.size+lookup.length+64);};
 await considerW(workPixels,'exact-flate',{exact:filter!=='/DCTDecode',resized:!!resizeInfo});
 if(gate.tryPalette)await palette(workPixels,'exact-palette',{exact:filter!=='/DCTDecode',resized:!!resizeInfo});
 else attempts.push({codec:'exact-palette',reason:'gated-'+gate.reasons.palette,metrics:content});
 if(gate.tryPredictor)await predictorW(workPixels,'exact-predictor',{exact:filter!=='/DCTDecode',resized:!!resizeInfo});
 else attempts.push({codec:'exact-predictor',reason:'gated-'+gate.reasons.predictor,metrics:content});
 // V5.10.5 JPEG recompression (Balanced/Extreme, DCT sources and Flate
 // sources alike — re-encoding a decoded Flate image as JPEG is lossy and
 // therefore only offered in non-lossless profiles, PSNR-validated).
 if(jp.recompress&&!oversizeExactOnly){
  const grayOut=allowGrayscale&&jp===JPEG_PROFILES.extreme; // explicit opt-in only, Extreme only
  // Sampling: 4:2:0 for photo-like/smooth content (locked < 0.5 — chroma
  // subsampling is near-free there); otherwise preserve the source
  // sampling (444 for text-like content, where 420 would blur strokes).
  // The PSNR floor still validates the result either way.
  const sampling=content.lockedFraction<contentThresholds.jpegResizeMaxLockedFraction?'420':(jpegInfo?.sampling==='420'?'420':'444');
  const re=encodeJpeg(workPixels,workW,workH,c,{quality:jp.quality,sampling,grayscale:grayOut});
  const back=decodeJpeg(re);
  // Grayscale output is 1-component: score it against the source's
  // luminance AND in RGB space (gray replicated to 3 channels).
  // V5.10.7 (bug 4): luma alone hid total chroma loss (synthetic photo:
  // luma 35.2 dB, rendered RGB 14.6 dB / SSIM 0.42). Both must clear the
  // floor; a luma pass with an RGB fail is refused as rgb-psnr-below-floor.
  let psnr,rgbPsnr=null;
  if(grayOut){const g=grayRgbPsnrDb(back.pixels,workPixels);psnr=g.luma;rgbPsnr=g.rgb;}
  else psnr=psnrDb(back.pixels,workPixels);
  const d={...workDict,'/Filter':'/DCTDecode'};delete d['/DecodeParms'];
  if(grayOut){d['/ColorSpace']='/DeviceGray';d['/BitsPerComponent']=8;}
  if(psnr>=jp.psnrFloor&&(rgbPsnr===null||rgbPsnr>=jp.psnrFloor))offer(new Blob([re]),'jpeg-recompress-q'+jp.quality,{psnr,rgbPsnr,quality:jp.quality,sampling,grayscale:grayOut,resized:!!resizeInfo},d,re.length,{psnr,rgbPsnr});
  else attempts.push({codec:'jpeg-recompress-q'+jp.quality,reason:grayOut&&psnr>=jp.psnrFloor&&rgbPsnr!==null&&rgbPsnr<jp.psnrFloor?'rgb-psnr-below-floor':'psnr-below-floor',metrics:{psnr,rgbPsnr,quality:jp.quality}});
 }
 // RESEARCH ONLY (layered profile): ELTC / spatial-tone / ERL / MRC run
 // only here, and only when the content gate passes. Default profiles
 // (exact/guarded) never run them.
 if(layered&&gate.tryLossy){
  const r=coalesceTones(workPixels,workW,workH,c,{error:2,signal});
  if(r.metrics.changedSamples){await considerW(r.pixels,'eltc-e2',r.metrics);await palette(r.pixels,'eltc-palette-e2',r.metrics);if(gate.tryPredictor)await predictorW(r.pixels,'eltc-predictor-e2',r.metrics);}
  else attempts.push({codec:'eltc-e2',reason:'no-unlocked-tone-change',metrics:r.metrics});
  const s=spatialTone(workPixels,workW,workH,c,{error:2,signal});
  if(s.metrics.changedSamples){await considerW(s.pixels,'spatial-tone-e2',s.metrics);await palette(s.pixels,'spatial-palette-e2',s.metrics);if(gate.tryPredictor)await predictorW(s.pixels,'spatial-predictor-e2',s.metrics);}
  else attempts.push({codec:'spatial-tone-e2',reason:'no-unlocked-tone-change',metrics:s.metrics});
  if(c===1){const block=[8,4,2].find(k=>workW%k===0&&workH%k===0);if(block){const layer=await residualLayers(workPixels,workW,workH,{error:2,block,fusedOnly:true,signal});if(layer.reason)attempts.push({codec:'erl-fused',reason:layer.reason});else if(layer.metrics.changedSamples){await considerW(layer.pixels,'erl-fused',layer.metrics);if(gate.tryPredictor)await predictorW(layer.pixels,'erl-fused-predictor',layer.metrics);await palette(layer.pixels,'erl-fused-palette',layer.metrics);}else attempts.push({codec:'erl-fused',reason:'sample-identical-use-exact-codecs',metrics:layer.metrics});}}
  if(guarded&&c===1&&workW%2===0&&workH%2===0){const mr=await segmentMrc(new Blob([workPixels]),workW,workH,{signal});if(mr.reason)attempts.push({codec:'mrc-feasibility',reason:mr.reason});else{const {background,foreground,...metrics}=mr;attempts.push({codec:'mrc-feasibility',bytes:background.byteLength+foreground.byteLength,metrics,reason:'layer-streams-only-not-selected'});}}
 }else if(layered){
  attempts.push({codec:'eltc-e2',reason:'gated-'+gate.reasons.lossy,metrics:content});
  attempts.push({codec:'spatial-tone-e2',reason:'gated-'+gate.reasons.lossy,metrics:content});
  attempts.push({codec:'erl-fused',reason:'gated-'+gate.reasons.lossy,metrics:content});
 }
 if(!best){reply({ok:true,decision:{id:spec.id,selected:'original',sourceBytes:encoded.length,attempts}});return;}
 const z=new Uint8Array(await best.blob.arrayBuffer());
 if(m.returnBinary){
  const transferBuf=z.buffer;
  reply({ok:true,binary:{dict:best.dict,bytes:transferBuf},header,decision:{id:spec.id,selected:best.codec,sourceBytes:encoded.length,outputBytes:z.length,exact:best.codec.startsWith('exact-')&&filter!=='/DCTDecode',resized:!!resizeInfo,resize:resizeInfo,jpegSource:jpegInfo,psnr:best.psnr??null,attempts}},[transferBuf]);
 }else{
  reply({ok:true,object:{stream:{dict:best.dict,data:b64(z,signal)}},header,decision:{id:spec.id,selected:best.codec,sourceBytes:encoded.length,outputBytes:z.length,exact:best.codec.startsWith('exact-')&&filter!=='/DCTDecode',resized:!!resizeInfo,resize:resizeInfo,jpegSource:jpegInfo,psnr:best.psnr??null,attempts}});
 }
 }catch(e){if(signal.aborted)reply({ok:false,aborted:true,error:String(e.message??e).slice(0,120)});else reply({ok:false,error:String(e.message??e).slice(0,120)});}
};
