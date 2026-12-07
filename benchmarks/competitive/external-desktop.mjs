import {readFile,writeFile,mkdir} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {cpus,totalmem,platform,arch} from "node:os";
import {runExternalPair} from "./external-pair.js";
const dir=resolve(process.argv[2]??"doxa-build");
const out=resolve(process.argv[3]??"doxa-results");
await mkdir(out,{recursive:true});
const wasm=await readFile(resolve(dir,"doxa.wasm"));
const glue=await readFile(resolve(dir,"doxa.mjs"));
const hash=b=>createHash("sha256").update(b).digest("hex");
const wasmSha256=hash(wasm),glueSha256=hash(glue);
if(wasmSha256!=="806b9e281ebdb25d6f9d3eff016ba06fe8c0dad150b70076e895a947fcadb2ba"||
   glueSha256!=="6a3a86bb50a9280f6fd437629a7b9aaff6c6409e7be61746ef11df52fe522d85")
  throw Error("Doxa artifact differs from verified compatibility build");
const factory=(await import(pathToFileURL(resolve(dir,"doxa.mjs")).href)).default;
const environment={node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model??null,logicalCores:cpus().length,totalRamBytes:totalmem(),runner:process.env.RUNNER_ENVIRONMENT??null};
const reports=[];
for(const [width,height] of [[1000,1000],[1500,2000],[3072,4080]]){
  for(const cooperative of [true,false]){
    // Fresh WASM instance per configuration; module instantiation measured separately.
    const t=performance.now();
    const module=await factory({wasmBinary:wasm});
    const moduleInitMs=performance.now()-t;
    const report=await runExternalPair(module,{fixture:{kind:"shadowed",width,height,seed:42,withMask:true},
      cooperative,revision:process.env.GITHUB_SHA??null,onEvent:e=>console.error(width,height,cooperative,e.phase,e.index+1,e.engine)});
    const record={...report,environment,wasmSha256,glueSha256,moduleInitMs};
    await writeFile(resolve(out, width+"x"+height+"-"+(cooperative?"cooperative":"no-yield")+".json"),JSON.stringify(record,null,2)+"\n");
    reports.push({fixture:record.fixture,cooperative,summary:record.summary,complete:record.complete,
      moduleInitMs,measured:record.rounds.filter(r=>r.phase==="measured").map(r=>({order:r.order,samples:r.samples,parity:r.parity}))});
  }
}
const summary={environment,wasmSha256,glueSha256,revision:process.env.GITHUB_SHA??null,reports,
  note:"One hosted CI session, synthetic shadowed fixture per resolution. Not Android/browser, no physical RAM conclusions."};
await writeFile(resolve(out,"summary.json"),JSON.stringify(summary,null,2)+"\n");
console.log("CBS_SUMMARY "+JSON.stringify({...summary,reports:reports.map(({measured,...r})=>({...r,measured:measured.map(x=>({order:x.order,cupe:x.samples.cupe.ms??null,doxa:x.samples.doxa.ms??null,parity:x.parity}))}))}));
if(reports.some(r=>!r.complete))process.exitCode=1;
