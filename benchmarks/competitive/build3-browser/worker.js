import {runBuild3Pair} from "../build3-browser-pair.js";
self.onmessage=async({data:options})=>{
 try{
  const report=await runBuild3Pair({...options,onEvent:event=>self.postMessage({type:"progress",event})});
  self.postMessage({type:"done",report:{...report,environment:{userAgent:self.navigator.userAgent,hardwareConcurrency:self.navigator.hardwareConcurrency??null,deviceMemoryGiB:self.navigator.deviceMemory??null,secureContext:self.isSecureContext}}});
 }catch(e){self.postMessage({type:"error",message:String(e?.message??e)});}
};
