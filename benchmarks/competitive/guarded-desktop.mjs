// Build 2.1, matched cooperative scheduling, same immutable grayscale input.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {cpus,totalmem,platform,arch} from "node:os";
import {makeFixture} from "./fixtures.js";
import {comparePixels,sha256} from "./runner.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling as alpha3} from "./alpha3-frozen-sauvola.js";
import {sauvolaRolling as guarded} from "../../src/image/sauvola.js";
import {doxaSauvola} from "./doxa-adapter.js";
const dir=resolve(process.argv[2]??"doxa-build"),dest=resolve(process.argv[3]??"guarded-results");
await mkdir(dest,{recursive:true});
const wasm=await readFile(resolve(dir,"doxa.wasm")),glue=await readFile(resolve(dir,"doxa.mjs"));
const hash=b=>createHash("sha256").update(b).digest("hex");
const wasmSha256=hash(wasm),glueSha256=hash(glue);
if(wasmSha256!=="806b9e281ebdb25d6f9d3eff016ba06fe8c0dad150b70076e895a947fcadb2ba"||glueSha256!=="6a3a86bb50a9280f6fd437629a7b9aaff6c6409e7be61746ef11df52fe522d85")throw Error("Doxa hash mismatch");
const frozen=await readFile(new URL("./alpha3-frozen-sauvola.js",import.meta.url));
const baselineBlob=createHash("sha1").update("blob "+frozen.length+"\0").update(frozen).digest("hex");
if(baselineBlob!=="c512c5d43892a06e51851b24bdb4cf94d772b08e")throw Error("Baseline blob mismatch");
const factory=(await import(pathToFileURL(resolve(dir,"doxa.mjs")).href)).default;
const report={schemaVersion:1,revision:process.env.GITHUB_SHA??null,baselineBlob,wasmSha256,glueSha256,startedUtc:new Date().toISOString(),environment:{node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model,logicalCores:cpus().length,totalMemoryBytes:totalmem()},parameters:{radius:15,k:.2,R:128,budgetBytes:64*1024*1024},warmups:2,runs:16,configurations:[],complete:false,note:"Same fixture, matched production cooperative CUPE scheduling. Doxa synchronous adapter. Warm timing includes runtime, output allocation, copies, cleanup; excludes fixture, module initialization, runtime construction and parity. One hosted Node session, not physical PSS or Android."};
const stats=values=>{const v=[...values].sort((a,b)=>a-b);const q=p=>{const i=(v.length-1)*p,l=Math.floor(i);return v[l]+(v[Math.ceil(i)]-v[l])*(i-l)};return {median:q(.5),best:v[0],min:v[0],max:v.at(-1),iqr:q(.75)-q(.25),count:v.length};};
for(const [width,height] of [[1000,1000],[1500,2000],[3072,4080]]){
 const {pixels}=makeFixture({kind:"shadowed",width,height,seed:42});
 const inputSha256=await sha256(pixels);
 for(const baseline of ["alpha3","doxa"]){
  const t=performance.now(),module=baseline==="doxa"?await factory({wasmBinary:wasm}):null,moduleInitMs=module?performance.now()-t:null;
  const config={width,height,kind:"shadowed",seed:42,inputSha256,baseline,moduleInitMs,rounds:[]};
  report.configurations.push(config);
  try{
   for(let i=0;i<report.warmups+report.runs;i++){
    const order=i%2?["guarded",baseline]:[baseline,"guarded"],round={phase:i<report.warmups?"warmup":"measured",index:i,order,samples:{},parity:null};
    config.rounds.push(round);
    let first=null;
    for(const name of order){
     const runtime=name==="doxa"?null:createRuntime({budgetBytes:report.parameters.budgetBytes});
     const start=performance.now();
     const r=name==="doxa"?doxaSauvola(module,pixels,width,height,report.parameters):await runtime.run(ctx=>(name==="alpha3"?alpha3:guarded)(pixels,width,height,ctx,report.parameters));
     const ms=performance.now()-start;
     round.samples[name]={ms,trackedBytes:r.peakTrackedBytes??null,wasmHeapBytes:r.wasmHeapBytes??null};
     if(r.output.length!==pixels.length)throw Error("Output length mismatch");
     if(name!=="doxa"&&r.peakTrackedBytes!==pixels.length+16*width)throw Error("Unexpected tracked allocation");
     if(first){round.parity=comparePixels(first,r.output);if(round.parity.mismatchedPixels)throw Error("Exact parity failed "+JSON.stringify({width,height,baseline,i,parity:round.parity}));}else first=r.output;
    }
   }
   const measured=config.rounds.filter(r=>r.phase==="measured");
   config.summary={baselineMs:stats(measured.map(r=>r.samples[baseline].ms)),guardedMs:stats(measured.map(r=>r.samples.guarded.ms)),pairedBaselineOverGuarded:stats(measured.map(r=>r.samples[baseline].ms/r.samples.guarded.ms)),comparedPixels:measured.reduce((s,r)=>s+r.parity.comparedPixels,0),mismatchedPixels:0};
   console.log("GUARDED_SUMMARY "+JSON.stringify({width,height,baseline,summary:config.summary}));
  }catch(e){config.error=String(e.message??e);await writeFile(resolve(dest,"report.json"),JSON.stringify(report,null,2)+"\n");throw e;}
  await writeFile(resolve(dest,"report.json"),JSON.stringify(report,null,2)+"\n");
 }
}
report.complete=true;report.finishedUtc=new Date().toISOString();await writeFile(resolve(dest,"report.json"),JSON.stringify(report,null,2)+"\n");
