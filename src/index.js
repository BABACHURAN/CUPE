// CUPE facade (experimental). One shared budget, one cancellation model.
// No lab UI, no DOM globals at import time. PDF compression delegates to an
// injected backend (the Build 7 AGPL add-on worker, or the own pipeline when
// it lands) so the MIT facade never bundles MuPDF.
import {createBudget} from './core/bounded-runtime.js';
export const CUPE_VERSION='0.3.0-alpha.1';
export function createCupe({budgetBytes=128*1024*1024,pdfBackend=null}={}){
 const budget=createBudget(budgetBytes);
 let active=false,closed=false;
 async function guard(signal,fn){
  if(closed)throw Error('cupe instance is closed');
  signal?.throwIfAborted();
  if(active)throw Error('another CUPE job is already active');
  active=true;
  try{return await fn()}finally{active=false}
 }
 return {
  version:CUPE_VERSION,
  budget,
  async compress(file,{mode='balanced',signal,onProgress}={}){
   return guard(signal,async()=>{
    if(!pdfBackend)throw Error('no PDF backend configured: pass pdfBackend (own pipeline default, MuPDF add-on optional)');
    const lease=budget.reserve(Math.min(file.size,budget.capacity));
    try{
     signal?.throwIfAborted();
     const out=await pdfBackend(file,{mode,signal,onProgress,budget});
     signal?.throwIfAborted();
     return {blob:out.blob??out,report:{inputBytes:file.size,outputBytes:(out.blob??out).size,mode,verified:out.verified??false,peakTrackedBytes:budget.peak,trackedBytesNotRam:true}};
    }finally{lease.release()}
   });
  },
  async resizeImage(file,{maxSide=1920,quality=0.85,signal}={}){
   return guard(signal,async()=>{
    signal?.throwIfAborted();
    const bmp=await createImageBitmap(file);
    const lease=budget.reserve(bmp.width*bmp.height*4);
    try{
     signal?.throwIfAborted();
     const scale=Math.min(1,maxSide/Math.max(bmp.width,bmp.height));
     const w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale));
     const cv=document.createElement('canvas');cv.width=w;cv.height=h;
     cv.getContext('2d').drawImage(bmp,0,0,w,h);
     signal?.throwIfAborted();
     let blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',quality));
     let kept=false;
     if(scale>=1&&blob.size>=file.size){blob=file;kept=true}
     return {blob,report:{inputBytes:file.size,outputBytes:blob.size,width:w,height:h,keptOriginal:kept,peakTrackedBytes:budget.peak,trackedBytesNotRam:true}};
    }finally{lease.release();bmp.close()}
   });
  },
  async close(){
   if(budget.used!==0)throw Error('budget lease leaked: '+budget.used+' tracked bytes still reserved');
   closed=true;
  },
 };
}
