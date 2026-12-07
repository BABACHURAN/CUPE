import {runBenchmark} from "./runner.js";
import {parseArgs} from "node:util";
import {execFileSync} from "node:child_process";
import {cpus,totalmem,platform,arch} from "node:os";
const {values}=parseArgs({options:{kind:{type:"string",default:"shadowed"},width:{type:"string",default:"1000"},
height:{type:"string",default:"1000"},seed:{type:"string",default:"12345"},runs:{type:"string",default:"10"},
warmups:{type:"string",default:"2"},budget:{type:"string",default:"64"},radius:{type:"string",default:"15"}}});
let revision=null,dirty=null;
try{
  revision=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  dirty=Boolean(execFileSync("git",["status","--porcelain"],{encoding:"utf8"}).trim());
}catch{}
const controller=new AbortController();
process.once("SIGINT",()=>controller.abort(new Error("Interrupted")));
try{
  const report=await runBenchmark({fixture:{kind:values.kind,width:Number(values.width),height:Number(values.height),
    seed:Number(values.seed),withMask:["document","shadowed"].includes(values.kind)},runs:Number(values.runs),
    warmups:Number(values.warmups),budgetBytes:Number(values.budget)*1024*1024,radius:Number(values.radius),
    revision,signal:controller.signal,onEvent:e=>console.error(e.phase,e.index+1,e.mode)});
  report.environment={...report.environment,platform:platform(),arch:arch(),cpu:cpus()[0]?.model??null,
    logicalCores:cpus().length,totalRamBytes:totalmem(),dirty};
  console.log(JSON.stringify(report,null,2));
  if(!report.complete)process.exitCode=1;
}catch(error){console.error(error);process.exitCode=1;}
