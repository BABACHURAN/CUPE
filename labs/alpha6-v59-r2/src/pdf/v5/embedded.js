// Conservative selection from QPDF JSON metadata, without decoding full PDF pages.
import {edgeToneLimits} from './edge-tone.js';
const allowed=new Set(['/Type','/Subtype','/Width','/Height','/BitsPerComponent','/ColorSpace','/Filter','/Length','/Name','/Interpolate','/DecodeParms']);
export function eligibleImages(j,{guarded=false,maxImages=8}={}){
 const candidates=[],skipped={},refs=new Map();
 function walk(v,inXObject=false,depth=0){if(depth>64)throw Error('reference-depth');if(typeof v==='string'&&/^[1-9][0-9]* 0 R$/.test(v)){const r=refs.get(v)??{good:0,bad:0};r[inXObject?'good':'bad']++;refs.set(v,r);}else if(Array.isArray(v)){for(const x of v)walk(x,false,depth+1);}else if(v&&typeof v==='object'){for(const [k,x] of Object.entries(v))walk(x,k==='/XObject'||(inXObject&&typeof x==='string'),depth+1);}}
 for(const obj of Object.values(j?.qpdf?.[1]??{}))walk(obj);const skip=k=>skipped[k]=(skipped[k]??0)+1;
 for(const [id,obj] of Object.entries(j?.qpdf?.[1]??{})){const d=obj?.stream?.dict;if(d?.['/Subtype']!=='/Image')continue;
  if(!/^obj:[1-9]\d* 0 R$/.test(id)||Object.keys(d).some(k=>!allowed.has(k))){skip('complex-dictionary');continue;}
  const w=d['/Width'],h=d['/Height'],c=d['/ColorSpace']==='/DeviceGray'?1:d['/ColorSpace']==='/DeviceRGB'?3:0;
  if(d['/BitsPerComponent']!==8||!c||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>edgeToneLimits.pixels||w*h*c>edgeToneLimits.rawBytes){skip('layout-budget-or-colorspace');continue;}
  const use=refs.get(id.slice(4));if(!use?.good||use.bad){skip('non-resource-or-indirect-use');continue;}
  const filter=d['/Filter']??null;if(filter!==null&&filter!=='/FlateDecode'&&!(guarded&&filter==='/DCTDecode')){skip('unsupported-filter');continue;}
  const dp=d['/DecodeParms'];let predictor=1;
  if(dp!==undefined){
   if(filter!=='/FlateDecode'||!dp||typeof dp!=='object'||Array.isArray(dp)||Object.keys(dp).some(k=>!['/Predictor','/Colors','/BitsPerComponent','/Columns'].includes(k))||dp['/Predictor']!==15||(dp['/Colors']??1)!==c||(dp['/BitsPerComponent']??8)!==8||(dp['/Columns']??1)!==w){skip('unsupported-decode-parameters');continue;}
   predictor=15;
  }
  candidates.push({id,w,h,c,filter,predictor,dict:d});
 }
 // Prioritize potential savings without relying on page order. Limit work per research job.
 candidates.sort((a,b)=>b.w*b.h*b.c-a.w*a.h*a.c||a.id.localeCompare(b.id));
 return {images:candidates.slice(0,maxImages),skipped,totalEligible:candidates.length,deferred:Math.max(0,candidates.length-maxImages)};
}
export function makePatch(header,objects){if(header?.jsonversion!==2)throw Error('patch-header');return {qpdf:[{jsonversion:2,pdfversion:header.pdfversion},objects]};}
export function sameImageDict(a,b){const clean=x=>Object.fromEntries(Object.entries(x).filter(([k])=>k!=='/Length').sort(([k],[l])=>k.localeCompare(l)));return JSON.stringify(clean(a))===JSON.stringify(clean(b));}

// Indexed palettes may intentionally alter BPC, but not image dimensions, page structure or image count.
export function sameCustomInventory(a,b){const dims=v=>v.imageGeometry.map(x=>JSON.stringify(JSON.parse(x).slice(0,2))).sort();return !a.protectedFeatures.length&&!b.protectedFeatures.length&&a.pageCount===b.pageCount&&a.outlineCount===b.outlineCount&&a.imageCount===b.imageCount&&JSON.stringify(a.pages)===JSON.stringify(b.pages)&&JSON.stringify(dims(a))===JSON.stringify(dims(b));}
