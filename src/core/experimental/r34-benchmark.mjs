import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {performance} from 'node:perf_hooks';
import {cpus,totalmem,availableParallelism} from 'node:os';
import {writeFileSync} from 'node:fs';
import {createBudget,runBounded} from './bounded-runtime.mjs';
import {createBufferPool} from './buffer-pool.mjs';
import {createWorkerPool} from './worker-pool.mjs';
const KiB=1024,MiB=1024*KiB,repeat=3;
const factory=()=>new Worker(new URL('./worker-fixture.mjs',import.meta.url));
const rows=[];
const scratchSizes=Array.from({length:500},(_,i)=>[64*KiB,256*KiB,MiB][i%3]);
const workerSizes=Array.from({length:24},(_,i)=>i%2?MiB:256*KiB);
const scratchChecksum=1000,workerChecksum=workerSizes.reduce((s,n)=>s+n*17,0);
function scratch(cached){
 const b=createBudget(4*MiB),p=createBufferPool({budget:b,maxCachedBytes:cached?2*MiB:0,maxPooledBytes:MiB});
 let sum=0;const start=performance.now();
 for(const n of scratchSizes){const a=p.acquire(n);a.view.fill(1);sum+=a.view[0]+a.view[n-1];a.release();}
 const stats=p.stats();assert.equal(p.close(),0);const wallMs=performance.now()-start;
 assert.equal(b.used,0);assert.equal(sum,scratchChecksum);assert.ok(b.peak<=b.capacity);
 return {family:'scratch',variant:cached?'pooled':'fresh',tasks:scratchSizes.length,wallMs,checksum:sum,peakTrackedBytes:b.peak,allocations:stats.allocations,hits:stats.hits,cachedBeforeClose:stats.cachedBytes,finalTrackedBytes:b.used};
}
async function workers({size,reuse,transfer}){
 const b=createBudget(8*MiB),p=createWorkerPool({factory,size,reuse});let sum=0;
 const rssBefore=process.memoryUsage.rss();let rssPeak=rssBefore;
 const sample=()=>{rssPeak=Math.max(rssPeak,process.memoryUsage.rss());};
 const timer=setInterval(sample,10),start=performance.now();let r;
 try{r=await runBounded(workerSizes,{budget:b,concurrency:size,estimate:n=>n*(transfer?1:2),run:async n=>{const buffer=new ArrayBuffer(n);return p.run({buffer},{transfer:transfer?[buffer]:[],timeoutMs:10000});},onResult:async v=>{sum+=v;sample();}});}finally{await p.close();sample();clearInterval(timer);}
 const wallMs=performance.now()-start,stats=p.stats();assert.equal(sum,workerChecksum);assert.equal(r.completed,workerSizes.length);assert.equal(b.used,0);assert.equal(stats.live,0);assert.ok(b.peak<=b.capacity);
 return {family:'worker',variant:`${reuse?'warm':'fresh'}-${size}-${transfer?'transfer':'clone'}`,tasks:workerSizes.length,wallMs,checksum:sum,peakTrackedBytes:b.peak,maxActive:r.maxActive,workersSpawned:stats.spawned,workersRetired:stats.retired,rssBeforeBytes:rssBefore,rssPeakObservedBytes:rssPeak,finalTrackedBytes:b.used,finalLiveWorkers:stats.live};
}
// Warm the local scratch kernel; rotate order to reduce systematic order bias.
scratch(false);scratch(true);
for(let rep=0;rep<repeat;rep++)for(const cached of (rep%2?[true,false]:[false,true]))rows.push({rep:rep+1,...scratch(cached)});
const cases=[{size:1,reuse:false,transfer:true},{size:1,reuse:true,transfer:true},{size:2,reuse:true,transfer:true},{size:4,reuse:true,transfer:true},{size:2,reuse:true,transfer:false}];
for(let rep=0;rep<repeat;rep++)for(let i=0;i<cases.length;i++)rows.push({rep:rep+1,...await workers(cases[(i+rep*2)%cases.length])});
const cancelMs=[];for(let i=0;i<10;i++){
 const p=createWorkerPool({factory});try{await p.run({buffer:new ArrayBuffer(KiB)});const c=new AbortController(),pending=p.run({hang:true},{signal:c.signal});const check=assert.rejects(pending,{name:'AbortError'});const start=performance.now();c.abort();await check;cancelMs.push(performance.now()-start);assert.equal(p.stats().live,0);}finally{await p.close();}
}
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
const summary=[...new Set(rows.map(r=>r.variant))].map(variant=>{const r=rows.filter(x=>x.variant===variant);return {variant,medianMs:median(r.map(x=>x.wallMs)),minMs:Math.min(...r.map(x=>x.wallMs)),maxMs:Math.max(...r.map(x=>x.wallMs)),peakTrackedBytes:Math.max(...r.map(x=>x.peakTrackedBytes)),allocations:r[0].allocations,workersSpawned:r[0].workersSpawned,checksum:r[0].checksum};});
const result={environment:{node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,parallelism:availableParallelism(),hostReportedMemoryBytes:totalmem()},repeat,description:'Synthetic scratch and worker kernels, wall time includes cleanup; tracked bytes exclude runtime overhead. RSS sampled, not a physical device measurement.',rows,summary,cancellation:{samplesMs:cancelMs,medianMs:median(cancelMs),maxMs:Math.max(...cancelMs)}};
writeFileSync(process.argv[2]??'r34-results.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({environment:result.environment,summary,cancellation:result.cancellation},null,2));
