import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {cpus,availableParallelism} from 'node:os';
import {writeFileSync,appendFileSync} from 'node:fs';
import {createPipelineRuntime} from './pipeline-runtime.mjs';
import {createRasterDriver,transform,sample} from './pipeline-kernels.mjs';
import {memoryBackend} from './temp-store.mjs';
import {diskBackend} from './node-storage.mjs';
const MiB=1048576,rows=[],hashes=new Map();
function* inputs(count){for(let seed=0;seed<count;seed++){const width=seed%2?256:128;yield {width,height:width,seed};}}
const cases=['inline','warm-memory','warm-disk'];
const output=process.argv[2]??'r8-results.json',counts=process.argv[3]?[Number(process.argv[3])]:[100,500,1000];
if(counts.some(n=>![100,500,1000].includes(n)))throw Error('Invalid count');
writeFileSync(output+'.jsonl','');
for(const count of counts)for(let repeat=0;repeat<3;repeat++){
 const variants=count===100?[...cases,'fresh-memory']:cases;
 for(let i=0;i<variants.length;i++){
  const mode=variants[(i+repeat)%variants.length];
  const runtime=mode==='inline'?null:createPipelineRuntime({budgetBytes:8*MiB,scratchBytes:MiB,storageBytes:MiB,chunkBytes:16384,backendFactory:mode.endsWith('disk')?diskBackend:memoryBackend,workerFactory:()=>new Worker(new URL('./pipeline-worker.mjs',import.meta.url)),reuse:mode!=='fresh-memory'});
  for(const kind of (repeat%2?['resize','threshold']:['threshold','resize'])){
   const driver=createRasterDriver(kind),hash=createHash('sha256');let outputBytes=0,digest,committed=false,r;
   const start=performance.now();
   if(!runtime){for(const item of inputs(count)){const buffer=new ArrayBuffer(item.width*item.height),pixels=new Uint8Array(buffer);for(let j=0;j<pixels.length;j++)pixels[j]=sample(j,item.seed);const out=transform({kind,...item,buffer});assert.ok(driver.verify(item,out));hash.update(out);outputBytes+=out.length;}digest=hash.digest('hex');committed=true;}
   else{r=await runtime.runJob({items:inputs(count),driver,sink:{write(c){hash.update(c);outputBytes+=c.length;},commit(){digest=hash.digest('hex');committed=true;},rollback(){committed=false;}}});assert.equal(r.schedule.completed,count);assert.equal(r.remainingReservedBytes,0);assert.equal(r.storage.files,0);assert.equal(r.workers.live,0);assert.ok(r.peakReservedBytes<=8*MiB);assert.equal(r.outputBytes,outputBytes);}
   const wallMs=performance.now()-start,key=kind+':'+count;assert.ok(committed);if(hashes.has(key))assert.equal(digest,hashes.get(key));else hashes.set(key,digest);
   const row={count,kind,mode,repeat:repeat+1,wallMs,outputBytes,digest,peakReservedBytes:r?.peakReservedBytes??null,remainingReservedBytes:r?.remainingReservedBytes??null,remainingFiles:r?.storage.files??null,liveWorkers:r?.workers.live??null,workersSpawned:r?.workers.spawned??null,allocations:r?.pool.allocations??null};rows.push(row);appendFileSync(output+'.jsonl',JSON.stringify(row)+'\n');console.error(count,kind,mode,repeat+1,wallMs.toFixed(2));
  }
 }
}
const summary=[];for(const count of [100,500,1000])for(const kind of ['threshold','resize'])for(const mode of [...cases,'fresh-memory']){const a=rows.filter(r=>r.count===count&&r.kind===kind&&r.mode===mode);if(a.length)summary.push({count,kind,mode,medianMs:a.map(r=>r.wallMs).sort((a,b)=>a-b)[1],minMs:Math.min(...a.map(r=>r.wallMs)),maxMs:Math.max(...a.map(r=>r.wallMs)),workersSpawned:a[0].workersSpawned,allocations:a[0].allocations,peakReservedBytes:a[0].peakReservedBytes});}
const result={environment:{node:process.version,platform:process.platform,cpu:cpus()[0]?.model,parallelism:availableParallelism()},note:'Synthetic grayscale raster workloads; inline baseline skips staging and workers; fresh baseline only at 100 tasks. Three repeats, same process; tracked reservations not RAM.',rows,summary};writeFileSync(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(summary,null,2));
