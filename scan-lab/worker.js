import {runScan} from "./engine.js";
self.onmessage=async({data:d})=>{try{const result=await runScan({...d,gray:new Uint8Array(d.input),onProgress:(value,stage)=>self.postMessage({type:"progress",value,stage})});self.postMessage({type:"done",...result});}catch(e){self.postMessage({type:"error",message:e.message||String(e)});}};
