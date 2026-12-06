import {createRuntime} from "../src/core/runtime.js";
import {sauvolaBanded,sauvolaReference,sauvolaRolling,sauvolaRollingLegacy,planSauvola,planRollingSauvola} from "../src/image/sauvola.js";
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s.length%2?s[s.length>>1]:(s[s.length/2-1]+s[s.length/2])/2;};
const engines={banded:sauvolaBanded,rolling:sauvolaRolling,legacy:sauvolaRollingLegacy,reference:sauvolaReference};
self.onmessage=async({data:d})=>{
 try{
 const {input,w,h,budget,reference,radius,k,runs,engine}=d;
 if(!["rolling","banded","both","compareRolling"].includes(engine)||![1,3,5].includes(runs))throw Error("Invalid benchmark configuration");
 const gray=new Uint8Array(input),opts={radius,k,R:128};
 const modes=engine==="both"?["rolling","banded"]:engine==="compareRolling"?["rolling","legacy"]:[engine];
 const bandPlan=modes.includes("banded")?planSauvola(w,h,radius,budget):null;
 const rollingPlan=modes.includes("rolling")?planRollingSauvola(w,h,budget):null;
 const fullBytes=w*h+16*(w+1)*(h+1),compare=reference>=fullBytes;
 if(compare)modes.push("reference");
 const primary=engine==="both"||engine==="compareRolling"?"rolling":engine;
 const samples=Object.fromEntries(modes.map(m=>[m,[]]));
 const pairs=modes.filter(m=>m!==primary);
 const mismatchesByPair=Object.fromEntries(pairs.map(m=>[primary+"Vs"+m[0].toUpperCase()+m.slice(1),0]));
 let output=null,completed=0;
 const total=runs*modes.length;
 const report={build:5,rollingSchedule:{policy:"time-based",sliceMs:32,checkEveryRows:16},legacySchedule:{policy:"fixed-rows",yieldRows:128},startedUtc:new Date().toISOString(),width:w,height:h,parameters:opts,engine,primary,budgetBytes:budget,referenceBudgetBytes:reference,bandRows:bandPlan?.bandRows??null,rollingScratchBytes:rollingPlan?.scratchBytes??null,fullFrameEstimatedBytes:fullBytes,inputBytes:gray.byteLength,runs,referenceStatus:compare?"compared":reference?"skipped: exceeds selected budget":"disabled",samples};
 for(let i=0;i<runs;i++){
 output=null;
 const outputs={};
 // Rotate order to distribute first-run and allocation effects.
 const offset=i%modes.length,order=[...modes.slice(offset),...modes.slice(0,offset)];
 for(const mode of order){
 const cap=mode==="reference"?reference:budget;
 const runtime=createRuntime({budgetBytes:cap});
 const t=performance.now();
 const result=await runtime.run(ctx=>engines[mode](gray,w,h,ctx,{...opts,budgetBytes:cap}),{onProgress:p=>self.postMessage({type:"progress",value:(completed+p)/total,stage:mode+" "+(i+1)+"/"+runs})});
 samples[mode].push({ms:performance.now()-t,trackedBytes:result.peakTrackedBytes});
 outputs[mode]=result.output;
 completed++;
 }
 for(const mode of pairs){
 const key=primary+"Vs"+mode[0].toUpperCase()+mode.slice(1),a=outputs[primary],b=outputs[mode];
 for(let j=0;j<a.length;j++)if(a[j]!==b[j])mismatchesByPair[key]++;
 }
 output=outputs[primary];
 }
 report.medianMs=Object.fromEntries(modes.map(m=>[m,median(samples[m].map(s=>s.ms))]));
 report.mismatchesByPair=mismatchesByPair;
 report.mismatchedPixelsAcrossRuns=pairs.length?Object.values(mismatchesByPair).reduce((a,b)=>a+b,0):null;
 report.finishedUtc=new Date().toISOString();
 report.note="Timing includes cooperative yields; excludes decode, transfer, preview and comparison. Allocations are per-engine tracked output and scratch only, excluding input, retained comparison outputs, browser and GC overhead. Aggregate mismatch count sums primary-vs-other pairs.";
 self.postMessage({type:"done",report,output:output.buffer},[output.buffer]);
 }catch(e){self.postMessage({type:"error",message:e.message||String(e)});}
};
