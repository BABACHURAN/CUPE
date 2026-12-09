import {Worker} from 'node:worker_threads';import {createHash} from 'node:crypto';import {performance} from 'node:perf_hooks';import {writeFileSync} from 'node:fs';import {cpus,availableParallelism} from 'node:os';import assert from 'node:assert/strict';
import {createPipelineRuntime} from './pipeline-runtime.mjs';import {createRasterDriver} from './pipeline-kernels.mjs';import {memoryBackend} from './temp-store.mjs';import {diskBackend} from './node-storage.mjs';
const MiB=1048576,items=Array.from({length:24},(_,seed)=>({width:512,height:512,seed})),rows=[],expected=new Map();
const configs=[['memory',false],['memory',true],['disk',false],['disk',true]];
for(let rep=0;rep<3;rep++)for(let i=0;i<4;i++){
 const [mode,reuse]=configs[(i+rep)%4];const runtime=createPipelineRuntime({budgetBytes:8*MiB,scratchBytes:MiB,storageBytes:MiB,chunkBytes:65536,backendFactory:mode==='memory'?memoryBackend:diskBackend,workerFactory:()=>new Worker(new URL('./pipeline-worker.mjs',import.meta.url)),reuse});
 for(const kind of (rep%2?['resize','threshold']:['threshold','resize'])){
  const hash=createHash('sha256');let digest,committed=false;const sink={write(c){hash.update(c);},commit(){digest=hash.digest('hex');committed=true;},rollback(){committed=false;}};
  const start=performance.now(),r=await runtime.runJob({items,driver:createRasterDriver(kind),sink}),ms=performance.now()-start;
  assert.ok(committed);assert.equal(r.schedule.completed,24);assert.equal(r.remainingReservedBytes,0);assert.equal(r.workers.live,0);assert.equal(r.storage.files,0);
  if(expected.has(kind))assert.equal(digest,expected.get(kind));else expected.set(kind,digest);
  rows.push({kind,mode,reuse,repeat:rep+1,ms,digest,...r});
 }
}
const summary=[];for(const [mode,reuse] of configs)for(const kind of ['threshold','resize']){const a=rows.filter(r=>r.mode===mode&&r.reuse===reuse&&r.kind===kind);summary.push({kind,mode,reuse,medianMs:a.map(r=>r.ms).sort((a,b)=>a-b)[1],peakReservedBytes:Math.max(...a.map(r=>r.peakReservedBytes)),scratchPeakBytes:Math.max(...a.map(r=>r.scratchPeakBytes)),storagePeakBytes:Math.max(...a.map(r=>r.storagePeakBytes)),allocations:a[0].pool.allocations,workers:a[0].workers.spawned,outputBytes:a[0].outputBytes,digest:a[0].digest});}
const result={environment:{node:process.version,platform:process.platform,cpu:cpus()[0].model,parallelism:availableParallelism()},input:{items:24,width:512,height:512,repeat:3},rows,summary};writeFileSync('r6-results.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({environment:result.environment,summary},null,2));
