// Reproducible R10 tournament; run from a checked-out repository with Node 22+.
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {spawnSync} from 'node:child_process';
import {appendFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {createRuntime} from '../runtime.js';
import {scan,compareScans} from '../../../scan-lab/engine.js';
import {createPipelineRuntime} from './pipeline-runtime.mjs';
import {createP32Driver} from './p32-driver.mjs';
import {memoryBackend} from './temp-store.mjs';
const MiB=1048576;
const opts={radius:15,k:.2,R:128,budgetBytes:64*MiB};
async function cell(mode,w,h,seed){
 const gray=new Uint8Array(w*h);
 let state=seed>>>0;
 for(let i=0;i<gray.length;i++){
   state=(Math.imul(state,1664525)+1013904223)>>>0;
   const x=i%w,y=Math.floor(i/w);
   gray[i]=Math.max(0,Math.min(255,(y%32<3&&x%61<45?40:220)-Math.floor(60*x/w)+(state>>>28)));
 }
 const item={gray,w,h},start=performance.now();let blob,tracked,telemetry=null;
 async function original(){return createRuntime({budgetBytes:64*MiB}).run(ctx=>scan(gray,w,h,ctx,opts,'P32'));}
 if(mode==='original'){
   const r=await original();blob=r.output.blob;tracked=r.peakTrackedBytes;
 }else{
   const runtime=createPipelineRuntime({budgetBytes:64*MiB,scratchBytes:MiB,storageBytes:8*MiB,chunkBytes:65536,maxStageBytes:7*MiB,backendFactory:memoryBackend,workerFactory:()=>new Worker(new URL('./p32-node-worker.mjs',import.meta.url))});
   const parts=[];const driver=createP32Driver({mode,interactive:false});
   telemetry=await runtime.runJob({items:[item],driver,sink:{write(c){parts.push(c);},commit(){blob=new Blob(parts,{type:'image/png'});parts.length=0;},rollback(){parts.length=0;}}});
   tracked=telemetry.peakReservedBytes;
   assert.equal(telemetry.remainingReservedBytes,0);assert.equal(telemetry.workers.live,0);assert.equal(telemetry.storage.files,0);
 }
 const elapsedMs=performance.now()-start,rssPeakKiB=process.resourceUsage().maxRSS;
 const reference=mode==='original'?blob:(await original()).output.blob;
 const parity=await compareScans(reference,blob,w,h,1,1);
 assert.equal(parity.mismatchedPixels,0);
 return {mode,w,h,seed,elapsedMs,rssPeakKiB,pngBytes:blob.size,tracked,trackingDefinition:mode==='original'?'original explicit scratch/staging':'R6 root reservations including estimates and fixed partitions',comparedPixels:mode==='original'?0:parity.comparedPixels,mismatchedPixels:parity.mismatchedPixels,telemetry};
}
if(process.argv[2]==='--cell'){
 const [mode,w,h,seed]=process.argv.slice(3);console.log(JSON.stringify(await cell(mode,+w,+h,+seed)));
}else{
 const target=process.argv[2]??'p32-r10-results.jsonl';writeFileSync(target,'');
 for(const [w,h] of [[31,17],[512,512],[1000,1000],[3072,4080]])for(let rep=0;rep<3;rep++){
   const modes=['original','direct','worker'];for(let i=0;i<3;i++){
    const mode=modes[(i+rep)%3];
    const r=spawnSync(process.execPath,[new URL(import.meta.url).pathname,'--cell',mode,String(w),String(h),'42'],{encoding:'utf8',timeout:120000});
    if(r.status!==0)throw new Error(r.stderr||String(r.error));
    const row=JSON.parse(r.stdout);appendFileSync(target,JSON.stringify({...row,repeat:rep+1})+'\n');console.log(mode,w,h,rep+1,row.elapsedMs);
   }
 }
}
