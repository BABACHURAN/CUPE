import {optimizeCanonicalScan} from '../../src/pdf/canonical-scan-lossless.js';
self.onmessage=async({data:m})=>{
 try{
  const {blob,...stats}=await optimizeCanonicalScan(m.file,{budget:{sourceBytes:m.cap,imageBytes:m.imageCap,pages:50,retainedBytes:32*1048576,timeoutMs:90000},onProgress:({page,total})=>self.postMessage({progress:page,total})});
  self.postMessage({ok:true,blob,stats});
 }catch(e){self.postMessage({ok:false,error:String(e?.message??e)});}
};