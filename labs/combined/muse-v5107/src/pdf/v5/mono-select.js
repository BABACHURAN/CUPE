import {encodeG4,decodeG4,equalPacked} from './fax-g4.js';
import {deflateVerified} from './edge-tone.js';
export async function monoCandidates(raw,w,h,bits,{signal=new AbortController().signal,allowPack=true}={}){
 const s=Math.ceil(w/8);let p=raw;
 if(!(raw instanceof Uint8Array)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||![1,8].includes(bits)||raw.length!==(bits===1?s:w)*h||raw.length>8*1048576)throw Error('mono-layout');
 if(bits===8){if(!allowPack)return {reason:'packing-disabled'};p=new Uint8Array(s*h);for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const v=raw[y*w+x];if(v!==0&&v!==255)return {reason:'not-binary'};if(v===255)p[y*s+(x>>3)]|=128>>(x&7);}}}
 const t0=performance.now(),flate=await deflateVerified(p,signal),attempts=[{codec:'packed-flate',bytes:flate.size,verifiedMs:performance.now()-t0}];let best={blob:flate,filter:'/FlateDecode',bits:1,codec:'packed-flate',params:''};
 // Charge full dictionary overhead, not just codec bytes.
 const params=' /DecodeParms << /K -1 /Columns '+w+' /Rows '+h+' /BlackIs1 false >>';
 const t1=performance.now(),g=encodeG4(p,w,h,{maxBytes:Math.max(1,Math.min(8*1048576,flate.size)),signal});
 if(g){if(!equalPacked(p,decodeG4(g.bytes,w,h,{signal}),w,h))throw Error('fax-roundtrip');attempts.push({codec:'ccitt-g4',bytes:g.bytes.length,modes:g.modes,verifiedMs:performance.now()-t1});if(g.bytes.length+params.length+8<flate.size)best={blob:new Blob([g.bytes]),filter:'/CCITTFaxDecode',bits:1,codec:'ccitt-g4',params};}else attempts.push({codec:'ccitt-g4',reason:'not-smaller-cap'});
 return {...best,attempts,exact:true,explicitPackedBytes:p.byteLength};
}
