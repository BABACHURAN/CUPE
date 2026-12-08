// Conservative selection from QPDF JSON metadata, without decoding full PDF pages.
import {edgeToneLimits} from './edge-tone.js';
const allowed=new Set(['/Type','/Subtype','/Width','/Height','/BitsPerComponent','/ColorSpace','/Filter','/Length','/Name','/Interpolate']);
export function eligibleImages(j,{guarded=false,maxImages=8}={}){
 const candidates=[],skipped={};const skip=k=>skipped[k]=(skipped[k]??0)+1;
 for(const [id,obj] of Object.entries(j?.qpdf?.[1]??{})){const d=obj?.stream?.dict;if(d?.['/Subtype']!=='/Image')continue;
  if(!/^obj:[1-9]\d* 0 R$/.test(id)||Object.keys(d).some(k=>!allowed.has(k))){skip('complex-dictionary');continue;}
  const w=d['/Width'],h=d['/Height'],c=d['/ColorSpace']==='/DeviceGray'?1:d['/ColorSpace']==='/DeviceRGB'?3:0;
  if(d['/BitsPerComponent']!==8||!c||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>edgeToneLimits.pixels||w*h*c>edgeToneLimits.rawBytes){skip('layout-budget-or-colorspace');continue;}
  const filter=d['/Filter']??null;if(filter!==null&&filter!=='/FlateDecode'&&!(guarded&&filter==='/DCTDecode')){skip('unsupported-filter');continue;}
  candidates.push({id,w,h,c,filter,dict:d});
 }
 // Prioritize potential savings without relying on page order. Limit work per research job.
 candidates.sort((a,b)=>b.w*b.h*b.c-a.w*a.h*a.c||a.id.localeCompare(b.id));
 return {images:candidates.slice(0,maxImages),skipped,totalEligible:candidates.length,deferred:Math.max(0,candidates.length-maxImages)};
}
export function makePatch(header,objects){if(header?.jsonversion!==2)throw Error('patch-header');return {qpdf:[{jsonversion:2,pdfversion:header.pdfversion},objects]};}
export function sameImageDict(a,b){const clean=x=>Object.fromEntries(Object.entries(x).filter(([k])=>k!=='/Length').sort(([k],[l])=>k.localeCompare(l)));return JSON.stringify(clean(a))===JSON.stringify(clean(b));}
