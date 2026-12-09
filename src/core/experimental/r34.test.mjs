import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createBudget,runBounded} from './bounded-runtime.mjs';
import {createBufferPool} from './buffer-pool.mjs';
import {createWorkerPool} from './worker-pool.mjs';
const factory=()=>new Worker(new URL('./worker-fixture.mjs',import.meta.url));
const payload=()=>({buffer:new Uint8Array([1,2,3]).buffer});
test('pool reuse, clearing and cache accounting',()=>{
 const b=createBudget(32),p=createBufferPool({budget:b,maxCachedBytes:16,maxPooledBytes:16});
 const a=p.acquire(5);assert.equal(a.capacity,8);a.view.fill(99);a.release();a.release();assert.equal(b.used,8);
 const c=p.acquire(5);assert.deepEqual([...c.view],[0,0,0,0,0]);assert.equal(p.stats().hits,1);c.release();p.close();assert.equal(b.used,0);
});
test('pool evicts under pressure, rejects excess, closes live leases on return',()=>{
 const b=createBudget(16),p=createBufferPool({budget:b,maxCachedBytes:16,maxPooledBytes:16});
 p.acquire(8).release();const a=p.acquire(16);assert.equal(p.stats().evictions,1);assert.throws(()=>p.acquire(1),RangeError);
 assert.equal(p.close(),1);assert.equal(b.used,16);a.release();assert.equal(b.used,0);assert.throws(()=>p.acquire(1));
});
test('oversized scratch not cached and detached scratch discarded',()=>{
 const b=createBudget(64),p=createBufferPool({budget:b,maxCachedBytes:16,maxPooledBytes:8});
 p.acquire(17).release();assert.equal(b.used,0);const a=p.acquire(8);structuredClone(a.view.buffer,{transfer:[a.view.buffer]});a.release();assert.equal(b.used,0);p.close();
});
test('500 mixed scratch operations preserve bounds',()=>{
 const b=createBudget(1024),p=createBufferPool({budget:b,maxCachedBytes:512,maxPooledBytes:256});
 for(let i=0;i<500;i++){const a=p.acquire(1+(i*29)%600);a.view.fill(3);assert.ok(b.used<=1024);a.release();assert.ok(p.stats().cachedBytes<=512);}
 assert.equal(p.close(),0);assert.equal(b.used,0);
});
test('warm worker reuse and real transferable input',async()=>{
 const p=createWorkerPool({factory});try{for(let i=0;i<20;i++){const x=payload();assert.equal(await p.run(x,{transfer:[x.buffer]}),69);assert.equal(x.buffer.byteLength,0);}assert.equal(p.stats().spawned,1);}finally{await p.close();}assert.equal(p.stats().live,0);
});
test('busy rejection and abort then recovery',async()=>{
 const p=createWorkerPool({factory});try{const c=new AbortController(),a=p.run({hang:true},{signal:c.signal});await assert.rejects(p.run(payload()),/busy/);c.abort();await assert.rejects(a,{name:'AbortError'});assert.equal(await p.run(payload()),69);assert.equal(p.stats().spawned,2);}finally{await p.close();}
});
test('crash and timeout recover without automatic retry',async()=>{
 const p=createWorkerPool({factory});try{await assert.rejects(p.run({crash:true}),/injected crash/);await assert.rejects(p.run({hang:true},{timeoutMs:20}),/timeout/);assert.equal(await p.run(payload()),69);}finally{await p.close();}assert.equal(p.stats().live,0);
});
test('close interrupts active work and rejects later submissions',async()=>{
 const p=createWorkerPool({factory});const a=p.run({hang:true});const rejected=assert.rejects(a,/closed/);await p.close();await rejected;assert.equal(p.stats().live,0);await assert.rejects(p.run(payload()),/closed/);
});
test('fresh workers retire per task',async()=>{
 const p=createWorkerPool({factory,reuse:false});try{for(let i=0;i<3;i++)assert.equal(await p.run(payload()),69);assert.equal(p.stats().spawned,3);assert.equal(p.stats().live,0);}finally{await p.close();}
});
test('shared scheduler and worker pool run 500 tasks with bounded leases',async()=>{
 const b=createBudget(64*1024),p=createWorkerPool({factory,size:2});let sum=0;
 try{const r=await runBounded(Array.from({length:500},(_,i)=>i),{budget:b,concurrency:2,estimate:()=>32768,run:async()=>{const buffer=new ArrayBuffer(32768);return p.run({buffer},{transfer:[buffer]});},onResult:async value=>{sum+=value;}});assert.equal(r.completed,500);assert.equal(sum,500*32768*17);assert.equal(b.used,0);assert.ok(r.peakTrackedBytes<=b.capacity);assert.equal(p.stats().spawned,2);}finally{await p.close();}assert.equal(p.stats().live,0);
});
test('factory failure releases slot',async()=>{
 let attempts=0;const p=createWorkerPool({factory:()=>{if(!attempts++)throw Error('factory fault');return factory();}});
 try{await assert.rejects(p.run(payload()),/factory fault/);assert.equal(await p.run(payload()),69);}finally{await p.close();}
});
test('browser-shaped adapter ignores stale replies and fails closed on termination error',async()=>{
 class Fake extends EventTarget{
  constructor(){super();this.attempts=0;}
  postMessage({id}){queueMicrotask(()=>{this.dispatchEvent(new MessageEvent('message',{data:{id:id-1,ok:true,value:-1}}));this.dispatchEvent(new MessageEvent('message',{data:{id,ok:true,value:69}}));});}
  terminate(){if(!this.attempts++)throw Error('termination failed');}
 }
 const p=createWorkerPool({factory:()=>new Fake(),reuse:false});
 await assert.rejects(p.run(payload()),/termination failed/);assert.equal(p.stats().live,1);assert.equal(p.stats().closed,true);
 await assert.rejects(p.run(payload()),/closed/);await p.close();assert.equal(p.stats().live,0);
});
test('separate scratch partition and scheduler share a root budget without double reservation',async()=>{
 const root=createBudget(128),partition=root.reserve(64),scratch=createBudget(64),p=createBufferPool({budget:scratch,maxCachedBytes:64,maxPooledBytes:64});
 try{const result=await runBounded([1,2,3,4],{budget:root,concurrency:2,estimate:()=>32,run:async()=>{const b=p.acquire(32);try{b.view.fill(7);return b.view[0];}finally{b.release();}},onResult:async v=>assert.equal(v,7)});assert.equal(result.completed,4);assert.ok(root.peak<=128);assert.equal(root.used,64);}finally{assert.equal(p.close(),0);assert.equal(scratch.used,0);partition.release();}assert.equal(root.used,0);
});
