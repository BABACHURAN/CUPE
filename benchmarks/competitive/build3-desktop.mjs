// Build 3: exact, alternating paired comparisons against independent frozen kernels.
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {cpus,totalmem,platform,arch} from "node:os";
import {makeFixture} from "./fixtures.js";
import {comparePixels,sha256} from "./runner.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling as alpha3} from "./alpha3-frozen-sauvola.js";
import {sauvolaRolling as build21} from "./build21-frozen-sauvola.js";
import {sauvolaRolling as build3} from "../../src/image/sauvola.js";
const baselines={alpha3:"c512c5d43892a06e51851b24bdb4cf94d772b08e",build21:"483197aab075424dea23d77de6bc23f953b88145"};
for(const [name,expected] of Object.entries(baselines)){
 const b=await readFile(new URL(name==="alpha3"?"./alpha3-frozen-sauvola.js":"./build21-frozen-sauvola.js",import.meta.url));
 const actual=createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
 if(actual!==expected)throw Error(name+" frozen blob mismatch");
}
const dest=resolve(process.argv[2]??"build3-results");await mkdir(dest,{recursive:true});
const report={schemaVersion:1,revision:process.env.GITHUB_SHA??null,baselines,startedUtc:new Date().toISOString(),environment:{node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model,logicalCores:cpus().length,totalMemoryBytes:totalmem()},parameters:{radius:15,k:.2,R:128,budgetBytes:64*1024*1024},warmups:2,runs:16,configurations:[],complete:false,note:"Paired same-host Node warm kernel comparison, production cooperative scheduling. Not Android or physical RAM."};
const save=()=>writeFile(resolve(dest,"report.json"),JSON.stringify(report,null,2)+"\n");
const stats=values=>{const v=[...values].sort((a,b)=>a-b);const q=p=>{const i=(v.length-1)*p,l=Math.floor(i);return v[l]+(v[Math.ceil(i)]-v[l])*(i-l)};return {median:q(.5),best:v[0],min:v[0],max:v.at(-1),iqr:q(.75)-q(.25),count:v.length};};
const engines={alpha3,build21,build3};
for(const [width,height] of [[1000,1000],[1500,2000],[3072,4080]]){
 const {pixels}=makeFixture({kind:"shadowed",width,height,seed:42}),inputSha256=await sha256(pixels);
 for(const baseline of ["alpha3","build21"]){
  const config={width,height,kind:"shadowed",seed:42,inputSha256,baseline,rounds:[]};report.configurations.push(config);
  try{
   for(let i=0;i<report.warmups+report.runs;i++){
    const order=i%2?["build3",baseline]:[baseline,"build3"],round={phase:i<report.warmups?"warmup":"measured",index:i,order,samples:{},parity:null};config.rounds.push(round);
    let first=null;
    for(const name of order){
     const runtime=createRuntime({budgetBytes:report.parameters.budgetBytes}),start=performance.now();
     const r=await runtime.run(ctx=>engines[name](pixels,width,height,ctx,report.parameters));
     const ms=performance.now()-start;round.samples[name]={ms,trackedBytes:r.peakTrackedBytes};
     if(r.output.length!==pixels.length||r.peakTrackedBytes!==pixels.length+16*width)throw Error("Unexpected output or allocation");
     if(first){round.parity=comparePixels(first,r.output);if(round.parity.mismatchedPixels)throw Error("Exact parity failure "+JSON.stringify({width,height,baseline,i,parity:round.parity}));}else first=r.output;
    }
   }
   const m=config.rounds.filter(r=>r.phase==="measured"),ratios=m.map(r=>r.samples[baseline].ms/r.samples.build3.ms);
   config.summary={baselineMs:stats(m.map(r=>r.samples[baseline].ms)),build3Ms:stats(m.map(r=>r.samples.build3.ms)),pairedBaselineOverBuild3:stats(ratios),build3Wins:ratios.filter(r=>r>1).length,ties:ratios.filter(r=>r===1).length,comparedPixels:m.reduce((s,r)=>s+r.parity.comparedPixels,0),mismatchedPixels:0};
   console.log("BUILD3_SUMMARY "+JSON.stringify({width,height,baseline,summary:config.summary}));
  }catch(e){config.error=String(e.message??e);await save();throw e;}
  await save();
 }
}
report.complete=true;report.finishedUtc=new Date().toISOString();await save();
