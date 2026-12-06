import {runExternalPair} from "../external-pair.js";
import {sha256} from "../runner.js";

const expected={wasm:"806b9e281ebdb25d6f9d3eff016ba06fe8c0dad150b70076e895a947fcadb2ba",glue:"6a3a86bb50a9280f6fd437629a7b9aaff6c6409e7be61746ef11df52fe522d85"};
async function verified(name,digest){
  const url=new URL("./vendor/"+name,import.meta.url);
  const response=await fetch(url,{cache:"no-store"});
  if(!response.ok)throw Error("Missing local Doxa asset: "+name+" ("+response.status+")");
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(await sha256(bytes)!==digest)throw Error("Doxa SHA-256 mismatch: "+name);
  return bytes;
}
self.onmessage=async({data:options})=>{
  try{
    self.postMessage({type:"stage",text:"Verifying local Doxa assets"});
    const started=performance.now();
    const wasm=await verified("doxa.wasm",expected.wasm);
    const glue=await verified("doxa.mjs",expected.glue);
    const verificationMs=performance.now()-started;
    // Import the exact verified JS bytes, not a second network response.
    const url=URL.createObjectURL(new Blob([glue],{type:"text/javascript"}));
    let factory;
    try{factory=(await import(url)).default;}finally{URL.revokeObjectURL(url);}
    const t=performance.now();
    const module=await factory({wasmBinary:wasm});
    const moduleInitMs=performance.now()-t;
    const report=await runExternalPair(module,{...options,onEvent:event=>self.postMessage({type:"progress",event})});
    self.postMessage({type:"done",report:{...report,environment:{
      userAgent:self.navigator.userAgent,hardwareConcurrency:self.navigator.hardwareConcurrency??null,
      deviceMemoryGiB:self.navigator.deviceMemory??null,secureContext:self.isSecureContext
    },verificationMs,moduleInitMs,wasmSha256:expected.wasm,glueSha256:expected.glue}});
  }catch(e){self.postMessage({type:"error",message:String(e?.message??e)});}
};
