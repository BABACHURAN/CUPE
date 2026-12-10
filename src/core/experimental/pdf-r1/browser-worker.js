// Classic dedicated worker, one document per worker; no cross-document instance reuse.
let used=false;
self.onmessage=async ({data})=>{const {id,payload}=data;let jsUrl,wasmUrl;try{if(used)throw Error('One job per worker');used=true;
 const {runDocument,mountBrowser,verifyAssets}=await import('./engine.mjs');const {js,wasm}=await verifyAssets(payload.assets);
 jsUrl=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));wasmUrl=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));importScripts(jsUrl);
 if(typeof Module!=='function')throw Error('Missing QPDF factory');const q=await Module({locateFile:p=>{if(p!=='qpdf.wasm')throw Error('Unexpected asset');return wasmUrl;},print:()=>{},printErr:()=>{}});
 const value=await runDocument({q,input:payload.input,mode:payload.mode,mount:mountBrowser});self.postMessage({id,ok:true,value},value.bytes?[value.bytes]:[]);
 }catch(e){self.postMessage({id,ok:false,error:String(e?.message??e).slice(0,180)});}finally{if(jsUrl)URL.revokeObjectURL(jsUrl);if(wasmUrl)URL.revokeObjectURL(wasmUrl);}};
