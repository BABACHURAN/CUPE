import {createRuntime} from "../src/core/runtime.js";
import {sauvolaBanded,sauvolaReference,planSauvola} from "../src/image/sauvola.js";
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s.length%2?s[s.length>>1]:(s[s.length/2-1]+s[s.length/2])/2;};
self.onmessage=async({data:d})=>{
 try{
 const {input,w,h,budget,reference,radius,k,runs}=d;
 const gray=new Uint8Array(input),opts={radius,k,R:128};
 const plan=planSauvola(w,h,radius,budget);
 const fullBytes=w*h+16*(w+1)*(h+1);
 const compare=reference>=fullBytes;
 const samples={banded:[],reference:[]};let output=null,mismatches=0,completed=0;
 const total=runs*(compare?2:1);
 const report={build:3,startedUtc:new Date().toISOString(),width:w,height:h,parameters:opts,budgetBytes:budget,referenceBudgetBytes:reference,bandRows:plan.bandRows,fullFrameEstimatedBytes:fullBytes,inputBytes:gray.byteLength,runs,referenceStatus:compare?"compared":reference?"skipped: exceeds selected budget":"disabled",samples};
 for(let i=0;i<runs;i++){
 let a=null,b=null;output=null;
 const order=compare?(i%2?["reference","banded"]:["banded","reference"]):["banded"];
 for(const mode of order){
 const cap=mode==="reference"?reference:budget;
 const runtime=createRuntime({budgetBytes:cap});
 const t=performance.now();
 const result=await runtime.run(ctx=>(mode==="reference"?sauvolaReference:sauvolaBanded)(gray,w,h,ctx,{...opts,budgetBytes:cap}),{onProgress:p=>self.postMessage({type:"progress",value:(completed+p)/total,stage:mode+" "+(i+1)+"/"+runs})});
 samples[mode].push({ms:performance.now()-t,trackedBytes:result.peakTrackedBytes});
 if(mode==="reference")b=result.output;else a=result.output;
 completed++;
 }
 if(compare)for(let j=0;j<a.length;j++)if(a[j]!==b[j])mismatches++;
 output=a;
 }
 report.medianMs={banded:median(samples.banded.map(s=>s.ms)),reference:compare?median(samples.reference.map(s=>s.ms)):null};
 report.mismatchedPixelsAcrossRuns=compare?mismatches:null;
 report.finishedUtc=new Date().toISOString();
 report.note="Algorithm timing includes band yields; excludes decode, transfer, preview and comparison. Tracked allocation excludes input, retained comparison output, browser and GC overhead.";
 self.postMessage({type:"done",report,output:output.buffer},[output.buffer]);
 }catch(e){self.postMessage({type:"error",message:e.message||String(e)});}
};