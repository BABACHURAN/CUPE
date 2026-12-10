import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createHash} from "node:crypto";
import {diskBackend} from "./node-storage.mjs";
import {createPipelineRuntime} from "./pipeline-runtime.mjs";
import {mkdtemp,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createBudget} from './bounded-runtime.mjs';
import {createBufferPool} from './buffer-pool.mjs';
import {createWorkerPool} from './worker-pool.mjs';
import {createTempStore,memoryBackend} from './temp-store.mjs';
import {createTaskScheduler} from './task-scheduler.mjs';
import {createRecoveryScope,recoverScopes} from './recovery-scope.mjs';
const MiB=1048576;
const capacity={memoryBytes:64*MiB,tempBytes:1*MiB,workerSlots:4,cpuSlots:4};
const zero=s=>{const stats=s.stats();assert.equal(stats.pending,0);assert.equal(stats.active,0);assert.equal(stats.ledger.outstanding,0);for(const k of Object.keys(capacity)){assert.equal(stats.ledger.used[k],0);assert.ok(stats.ledger.peak[k]<=capacity[k]);}};
test('5000 mixed-priority staging tasks, bounded batches and exact output',async()=>{
 const s=createTaskScheduler({capacity,maxPending:64,maxActive:8});let completed=0;
 try{for(let base=0;base<5000;base+=64){
  const jobs=Array.from({length:Math.min(64,5000-base)},(_,i)=>{const id=base+i;let budget,pool,store,owned;
   return s.submit({priority:id%3,resources:{memoryBytes:16384,tempBytes:4096,cpuSlots:1},async run({signal}){
    budget=createBudget(16384);pool=createBufferPool({budget,maxCachedBytes:4096,maxPooledBytes:4096});owned=pool.acquire(4096);owned.view.fill(id%251);store=createTempStore({budget,backend:memoryBackend(),chunkBytes:1024,maxBytes:4096});
    await store.put('data',Array.from({length:4},(_,n)=>owned.view.subarray(n*1024,(n+1)*1024)),{signal});let total=0;
    await store.read('data',c=>{for(const b of c)assert.equal(b,id%251);total+=c.length;},{signal});assert.equal(total,4096);completed++;return id;
   },async cleanup(){await store?.close();owned?.release();assert.equal(pool?.close()??0,0);assert.equal(budget?.used??0,0);budget?.close();}});
  });assert.deepEqual(await Promise.all(jobs),Array.from({length:jobs.length},(_,i)=>base+i));zero(s);
 }assert.equal(completed,5000);assert.equal(s.stats().peakActive,4);}finally{await s.close();}zero(s);
});
const workerCode=`const {parentPort}=require('node:worker_threads');parentPort.on('message',({id,payload})=>{if(payload.mode==='crash')process.exit(7);if(payload.mode==='hang')return;const a=new Uint8Array(4096).fill(payload.n%251);parentPort.postMessage({id,ok:true,value:a},[a.buffer]);});`;
test('48 real worker jobs with crashes, timeouts, scopes and exact output',async()=>{
 const root=await mkdtemp(join(tmpdir(),'cupe-c25-')),s=createTaskScheduler({capacity,maxPending:64,maxActive:4});let cleaned=0;
 try{const jobs=Array.from({length:48},(_,n)=>{const mode=n%8===0?'crash':n%8===1?'hang':'ok';let pool,scope;
  return s.submit({resources:{memoryBytes:16*MiB,tempBytes:8192,workerSlots:1,cpuSlots:1},async run({signal}){
   scope=await createRecoveryScope({root});await writeFile(join(scope.path,'scratch'),new Uint8Array(4096));
   pool=createWorkerPool({factory:()=>new Worker(workerCode,{eval:true})});const result=await pool.run({n,mode},{signal,timeoutMs:mode==='hang'?250:5000});
   assert.equal(result.length,4096);for(const b of result)assert.equal(b,n%251);await writeFile(join(scope.path,'out'),result);assert.deepEqual(new Uint8Array(await readFile(join(scope.path,'out'))),result);return n;
  },async cleanup(){await pool?.close();assert.equal(pool?.stats().live??0,0);await scope?.close();cleaned++;}});
 });const results=await Promise.allSettled(jobs);for(let n=0;n<48;n++){const r=results[n];if(n%8===0){assert.equal(r.status,'rejected');assert.match(String(r.reason),/exited/);}else if(n%8===1){assert.equal(r.status,'rejected');assert.match(String(r.reason),/timeout/);}else{assert.equal(r.status,'fulfilled');assert.equal(r.value,n);}}
 assert.equal(cleaned,48);zero(s);assert.equal(s.stats().peakActive,4);assert.deepEqual(await readdir(root),[]);assert.equal((await recoverScopes({root})).removed.length,0);
 }finally{await s.close();await rm(root,{recursive:true,force:true});}
});
test('cancellation and cleanup quarantine preserve reservations until retry',async()=>{
 const s=createTaskScheduler({capacity,maxActive:1});let ready,release;const started=new Promise(r=>ready=r),gate=new Promise(r=>release=r);const ac=new AbortController();let attempts=0;
 const task=s.submit({resources:{memoryBytes:4096,tempBytes:2048,workerSlots:1,cpuSlots:1},signal:ac.signal,async run(){ready();await gate;},cleanup(){if(++attempts===1)throw Error('injected cleanup fault');}});const rejected=assert.rejects(task,AggregateError);
 await started;ac.abort();assert.equal(s.stats().ledger.used.memoryBytes,4096);release();await rejected;assert.equal(s.stats().quarantined,1);assert.equal(s.stats().ledger.used.tempBytes,2048);await s.close();zero(s);assert.equal(attempts,2);
});
test('128 MiB disk-backed pipeline streaming with 2 MiB logical root budget',async()=>{
 const root=await mkdtemp(join(tmpdir(),'cupe-c25-stream-')),chunkBytes=256*1024,total=128*MiB;let committed=false,rolled=false,bytes=0;
 const hashIn=createHash('sha256'),hashOut=createHash('sha256');
 try{const runtime=createPipelineRuntime({budgetBytes:2*MiB,scratchBytes:256*1024,storageBytes:512*1024,chunkBytes,maxStageBytes:total,backendFactory:()=>diskBackend({parent:root}),workerFactory:()=>assert.fail('unexpected worker'),staging:'always'});
  const driver={estimate:()=>MiB,async *process(){const data=new Uint8Array(chunkBytes);for(let i=0;i<total/chunkBytes;i++){data.fill(i%251);yield data;}},streamVerifier(){return {update:c=>hashIn.update(c),finish:n=>n===total};}};
  const sink={write(c){hashOut.update(c);bytes+=c.length;},commit(){committed=true;},rollback(){rolled=true;}};
  const r=await runtime.runJob({items:[0],driver,sink});assert.equal(bytes,total);assert.equal(r.outputBytes,total);assert.equal(hashIn.digest('hex'),hashOut.digest('hex'));assert.ok(committed&&!rolled);assert.equal(r.remainingReservedBytes,0);assert.ok(r.peakReservedBytes<=2*MiB);assert.equal(r.storage.files,0);assert.deepEqual(await readdir(root),[]);
 }finally{await rm(root,{recursive:true,force:true});}
});
