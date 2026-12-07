import {makeFixture} from "../benchmarks/competitive/fixtures.js";
import {createRuntime} from "../src/core/runtime.js";
import {scan} from "../scan-lab/engine.js";
import {unpackPng} from "../benchmarks/competitive/build4ce-runner.js";
import {unpackBinaryPng} from "../benchmarks/competitive/build51-runner.js";
const w=3072,h=4080,opts={radius:15,k:.2,R:128,budgetBytes:67108864};
const sha=async a=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",a)),x=>x.toString(16).padStart(2,"0")).join("");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let gray=null,engine=null,active=false;
self.onmessage=async({data:d})=>{try{
 if(d.type==="prepare"){if(gray||active)throw Error("Already prepared");engine=d.engine;if(!["4A","P32"].includes(engine))throw Error("Invalid engine");gray=makeFixture({width:w,height:h,kind:"shadowed",seed:42}).pixels;self.postMessage({type:"ready",hash:await sha(gray)});return;}
 if(d.type!=="start"||!gray||active)throw Error("Invalid state");active=true;
 const report={revision:"ALPHA4-RAM-1",engine,fixture:{width:w,height:h,kind:"shadowed",seed:42,inputSha256:await sha(gray)},params:opts,environment:{userAgent:navigator.userAgent,deviceMemoryGiB:navigator.deviceMemory??null,hardwareConcurrency:navigator.hardwareConcurrency??null},phases:{},samples:[],complete:false,note:"Date.now timestamps in device clock. Idle includes grayscale input and loaded modules; no preview. 100 sequential operations, first cold; final output retained in cooldown. Verification follows cooldown. ADB sampler measures whole Chrome process PSS, not exclusive engine RAM."};
 const phase=name=>{report.phases[name]=Date.now();self.postMessage({type:"phase",name});};
 phase("idle");await sleep(12000);phase("workload");
 let last=null;
 for(let i=0;i<100;i++){last=null;const start=performance.now(),r=await createRuntime({budgetBytes:opts.budgetBytes}).run(ctx=>scan(gray,w,h,ctx,opts,engine));const ms=performance.now()-start;last=r.output.blob;if(r.peakTrackedBytes!==(engine==="4A"?12598293:117674))throw Error("Unexpected tracked allocation");report.samples.push({index:i,ms,trackedBytes:r.peakTrackedBytes,pngBytes:last.size});self.postMessage({type:"progress",count:i+1});}
 phase("cooldown");await sleep(12000);phase("verification");const out=engine==="4A"?await unpackPng(last,w,h):await unpackBinaryPng(last,w,h);report.decodedSha256=await sha(out);phase("finished");report.complete=true;self.postMessage({type:"done",report});
 }catch(e){self.postMessage({type:"error",message:e.message||String(e)});}};
