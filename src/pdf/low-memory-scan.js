import {admitPdf} from './memory-admission.js';
import {optimizeCanonicalScan} from './canonical-scan-lossless.js';
// Narrow research entry point. It cannot use the unrestricted lab's gigabyte budgets.
// No fallback to whole-page rasterization. Do not wire to production until Android gates pass.
export async function compressLowMemoryScan(source,{mode='auto',deviceMemoryGiB=globalThis.navigator?.deviceMemory,signal=new AbortController().signal,onProgress=()=>{}}={}){
 signal.throwIfAborted();
 const admission=admitPdf(source,{mode,deviceMemoryGiB});
 if(!admission.accepted)return {blob:source,selected:'original',reason:admission.reason,sourceBytes:source.size,outputBytes:source.size,admission};
 const r=await optimizeCanonicalScan(source,{signal,onProgress,budget:admission.limits});
 signal.throwIfAborted();
 return {...r,admission};
}
