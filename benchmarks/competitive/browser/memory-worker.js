// Isolated single-engine workload for externally sampled browser memory.
import {makeFixture} from "../fixtures.js";
import {sha256} from "../runner.js";
import {doxaSauvola} from "../doxa-adapter.js";
import {createRuntime} from "../../../src/core/runtime.js";
import {sauvolaRolling} from "../../../src/image/sauvola.js";
import {sauvolaRolling as alpha3} from "../alpha3-frozen-sauvola.js";
import {toolboxBW,TOOLBOX_SOURCE_BLOB} from "../toolbox-adapter.js";
const hashes={wasm:"806b9e281ebdb25d6f9d3eff016ba06fe8c0dad150b70076e895a947fcadb2ba",glue:"6a3a86bb50a9280f6fd437629a7b9aaff6c6409e7be61746ef11df52fe522d85"};
const sleep=ms=>new Promise(r=>setTimeout(r,Math.max(0,ms)));
const stamp=()=>new Date().toISOString();
async function load(name,hash){
  const r=await fetch("./vendor/"+name,{cache:"no-store"});
  if(!r.ok)throw Error("Missing "+name);
  const data=new Uint8Array(await r.arrayBuffer());
  if(await sha256(data)!==hash)throw Error("Hash mismatch "+name);
  return data;
}
self.onmessage=async({data:{engine,smoke=false}})=>{
  const report={schemaVersion:1,revision:"CBS-build21-memory-2-toolbox",engine,startedUtc:stamp(),phases:{},samples:[],warmups:[],complete:false};
  try{
    if(!["alpha3","cupe","doxa","toolbox"].includes(engine)||typeof smoke!=="boolean")throw Error("Invalid engine");
    const count=smoke?2:30,period=smoke?100:2000,idle=smoke?100:15000;
    const width=smoke?1000:3072,height=smoke?1000:4080;
    report.settings={width,height,count,periodMs:period,idleMs:idle,smoke,seed:42,radius:15,k:.2,R:128};
    report.environment={userAgent:navigator.userAgent,deviceMemoryGiB:navigator.deviceMemory??null,hardwareConcurrency:navigator.hardwareConcurrency??null};
    const phase=name=>{report.phases[name]=stamp();self.postMessage({type:"stage",text:name});};
    phase("baselineStart");await sleep(idle);
    phase("setupStart");
    const {pixels}=makeFixture({kind:"shadowed",width,height,seed:42});
    report.inputSha256=await sha256(pixels);
    let module=null;
    if(engine==="doxa"){
      const wasm=await load("doxa.wasm",hashes.wasm);
      await load("doxa.mjs",hashes.glue);
      const factory=(await import("./vendor/doxa.mjs")).default;
      module=await factory({wasmBinary:wasm});report.hashes=hashes;
    }
    if(engine==="toolbox")report.toolboxSourceBlob=TOOLBOX_SOURCE_BLOB;
    const runtime=engine==="cupe"||engine==="alpha3"?createRuntime():null;
    async function run(){
      const start=performance.now(),startedUtc=stamp();
      const result=engine==="toolbox"?toolboxBW(pixels,width,height):engine!=="doxa"?await runtime.run(ctx=>(engine==="alpha3"?alpha3:sauvolaRolling)(pixels,width,height,ctx)):doxaSauvola(module,pixels,width,height);
      const ms=performance.now()-start;
      if(result.output.length!==pixels.length)throw Error("Unexpected output length");
      return {startedUtc,finishedUtc:stamp(),ms,trackedBytes:result.peakTrackedBytes??null,wasmHeapBytes:result.wasmHeapBytes??null,estimatedArrayBytes:result.estimatedArrayBytes??null,kernelMs:result.kernelMs??null};
    }
    for(let i=0;i<2;i++)report.warmups.push(await run());
    phase("workloadStart");const start=performance.now();
    for(let i=0;i<count;i++){
      await sleep(start+i*period-performance.now());
      const latenessMs=performance.now()-(start+i*period);
      const sample=await run();report.samples.push({...sample,index:i,latenessMs});
      self.postMessage({type:"progress",completed:i+1,total:count});
    }
    await sleep(start+count*period-performance.now());
    phase("cooldownStart");await sleep(idle);
    phase("cooldownEnd");
    report.complete=true;report.finishedUtc=stamp();
    self.postMessage({type:"done",report});
  }catch(e){
    report.error=String(e?.message??e);report.finishedUtc=stamp();
    self.postMessage({type:"done",report});
  }
};
