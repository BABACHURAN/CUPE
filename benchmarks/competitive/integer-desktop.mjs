// Benchmark-only, same fixture, alternating order, no production kernel changes.
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {cpus,totalmem,platform,arch} from "node:os";
import {execFileSync} from "node:child_process";
import {makeFixture} from "./fixtures.js";
import {sha256,summarize,comparePixels} from "./runner.js";
import {sauvolaIntegerCandidate,planIntegerColumns} from "./integer-candidate.js";
import {sauvolaRolling} from "../../src/image/sauvola.js";
import {createRuntime} from "../../src/core/runtime.js";
const destination=process.argv[2]??"integer-results";
await mkdir(destination,{recursive:true});
const revision=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
const report={schemaVersion:1,revision,startedUtc:new Date().toISOString(),environment:{node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,totalMemoryBytes:totalmem()},note:"Warm grayscale-to-binary timings; fixture generation, runtime construction and parity outside timing. Tracked allocation excludes input and native/GC overhead. Hosted Node results not Android results. No production changes.",configurations:[]};
const engines={float64:sauvolaRolling,uint32:sauvolaIntegerCandidate};
let failed=false;
for(const [width,height] of [[1000,1000],[1500,2000],[3072,4080]]){
 const {pixels}=makeFixture({kind:"shadowed",width,height,seed:42});
 const inputSha256=await sha256(pixels);
 for(const cooperative of [true,false]){
  const params={radius:15,k:.2,R:128,budgetBytes:64*1024*1024,...(cooperative?{}:{yieldRows:height})};
  const plan=planIntegerColumns(width,height,params.radius,params.budgetBytes);
  if(plan.columnType!=="uint32")throw Error("Unexpected fallback");
  const config={width,height,inputSha256,cooperative,parameters:params,warmups:2,runs:10,rounds:[],summary:null};
  for(let i=0;i<12;i++){
   const round={phase:i<2?"warmup":"measured",index:i<2?i:i-2,order:i%2?["uint32","float64"]:["float64","uint32"],samples:{},parity:null};
   let first=null;
   for(const name of round.order){
    try{
     const runtime=createRuntime({budgetBytes:params.budgetBytes});
     const t=performance.now();
     const result=await runtime.run(ctx=>engines[name](pixels,width,height,ctx,params));
     const ms=performance.now()-t;
     const expected=width*height+(name==="uint32"?8:16)*width;
     if(result.peakTrackedBytes!==expected||result.output.length!==pixels.length)throw Error("Allocation or output invariant failed");
     round.samples[name]={status:"ok",ms,trackedBytes:result.peakTrackedBytes};
     if(first)round.parity=comparePixels(first,result.output);else first=result.output;
    }catch(e){round.samples[name]={status:"error",message:String(e.message??e)};failed=true;}
   }
   if(round.parity?.mismatchedPixels!==0)failed=true;
   config.rounds.push(round);
  }
  const measured=config.rounds.filter(r=>r.phase==="measured");
  config.summary={engines:Object.fromEntries(Object.keys(engines).map(e=>[e,summarize(measured.map(r=>r.samples[e]))])),comparedPixels:measured.reduce((s,r)=>s+(r.parity?.comparedPixels??0),0),mismatchedPixels:measured.reduce((s,r)=>s+(r.parity?.mismatchedPixels??0),0),comparedRounds:measured.filter(r=>r.parity).length};
  report.configurations.push(config);
  console.log(JSON.stringify({width,height,cooperative,summary:config.summary}));
  await writeFile(join(destination,"integer-benchmark.json"),JSON.stringify(report,null,2)+"\n");
 }
}
report.complete=!failed;report.finishedUtc=new Date().toISOString();
await writeFile(join(destination,"integer-benchmark.json"),JSON.stringify(report,null,2)+"\n");
if(failed)process.exitCode=1;
