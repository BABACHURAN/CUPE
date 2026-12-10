import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {cpus,platform,arch} from 'node:os';
import {createBudget,runBounded} from './bounded-runtime.mjs';
import {createTaskScheduler} from './task-scheduler.mjs';
import {createTempStore,memoryBackend} from './temp-store.mjs';
const MiB=1048576, count=2048, batch=64, capacity={memoryBytes:64*MiB,tempBytes:16*MiB,workerSlots:4,cpuSlots:4};
const items=Array.from({length:count},(_,i)=>i), modes=['direct','bounded','scheduler'];
const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
async function task(n,kind){
 if(kind==='tiny')return n+1;
 const b=createBudget(16384),store=createTempStore({budget:b,backend:memoryBackend(),maxBytes:4096,chunkBytes:1024});
 try{const data=new Uint8Array(4096).fill(n%251);await store.put('x',Array.from({length:4},(_,i)=>data.subarray(i*1024,(i+1)*1024)));let v=0;await store.read('x',c=>{for(const x of c)v+=x;});assert.equal(v,4096*(n%251));return n+1;}finally{await store.close();assert.equal(b.used,0);b.close();}
}
async function run(mode,kind){let sum=0;const start=performance.now();
 if(mode==='direct'){for(const n of items)sum+=await task(n,kind);}
 if(mode==='bounded'){const b=createBudget(capacity.memoryBytes);await runBounded(items,{budget:b,concurrency:4,estimate:()=>16384,run:n=>task(n,kind),onResult:v=>{sum+=v;}});assert.equal(b.used,0);b.close();}
 if(mode==='scheduler'){const s=createTaskScheduler({capacity,maxPending:batch,maxActive:4});try{for(let i=0;i<count;i+=batch){const v=await Promise.all(items.slice(i,i+batch).map(n=>s.submit({resources:{memoryBytes:16384,tempBytes:4096,cpuSlots:1},run:()=>task(n,kind),cleanup:()=>{}})));for(const x of v)sum+=x;}assert.equal(s.stats().ledger.outstanding,0);}finally{await s.close();}}
 assert.equal(sum,count*(count+1)/2);return performance.now()-start;
}
const results=[];for(const kind of ['tiny','staged-4KiB']){
 for(const mode of modes)await run(mode,kind);
 const samples=Object.fromEntries(modes.map(m=>[m,[]]));for(let i=0;i<7;i++)for(let j=0;j<modes.length;j++){const mode=modes[(i+j)%modes.length];samples[mode].push(await run(mode,kind));}
 for(const mode of modes){const ms=median(samples[mode]);results.push({kind,mode,concurrency:mode==='direct'?1:4,count,medianMs:ms,tasksPerSecond:count/ms*1000,samplesMs:samples[mode]});}
}
console.log(JSON.stringify({node:process.version,platform:platform(),arch:arch(),logicalCores:cpus().length,cpu:cpus()[0]?.model,method:'7 samples per route, rotated order, one warmup per route; same task work and checksum; synthetic single-process JS, no actual workers in timed runs; staged mode uses C20 backend for every route; direct uses concurrency 1, both schedulers concurrency 4',results},null,2));
