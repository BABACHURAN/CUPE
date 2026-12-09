import test from 'node:test';import assert from 'node:assert/strict';import {access} from 'node:fs/promises';
import {createBudget} from './bounded-runtime.mjs';import {createTempStore,memoryBackend} from './temp-store.mjs';import {diskBackend} from './node-storage.mjs';
for(const factory of [memoryBackend,diskBackend]){
 test(factory.name+' roundtrip, quota, abort, failure, close',async()=>{
 const backend=await factory(),budget=createBudget(64),s=createTempStore({budget,backend,maxBytes:48,chunkBytes:8,maxFiles:2});
 try{
 assert.equal(await s.put('a',[Uint8Array.of(1,2,3),Uint8Array.of(4,5)]),5);
 const bytes=[];await s.read('a',c=>bytes.push(...c));assert.deepEqual(bytes,[1,2,3,4,5]);
 await assert.rejects(s.put('../x',[]));await assert.rejects(s.put('a',[]));await assert.rejects(s.put('large',[new Uint8Array(9)]));
 await assert.rejects(s.put('quota',Array.from({length:6},()=>new Uint8Array(8))),/quota/);
 const ac=new AbortController();async function* aborted(){yield new Uint8Array(8);ac.abort();yield new Uint8Array(8);}
 await assert.rejects(s.put('cancel',aborted(),{signal:ac.signal}));
 await assert.rejects(s.read('a',()=>{throw Error('sink');}),/sink/);
 assert.equal(s.stats().files,1);assert.equal(budget.used,backend.retainsMemory?5:0);
 assert.equal(await s.remove('a'),true);assert.equal(await s.remove('a'),false);
 for(let i=0;i<100;i++){await s.put('x',[Uint8Array.of(i)]);await s.read('x',c=>assert.equal(c[0],i));await s.remove('x');}
 assert.equal(budget.used,0);assert.equal(s.stats().files,0);
 }finally{await s.close();await s.close();}if(backend.dir)await assert.rejects(access(backend.dir));
 });
}
test('busy operation rejects instead of accumulating queued chunks',async()=>{const b=createBudget(32),s=createTempStore({budget:b,backend:memoryBackend()});let release;const gate=new Promise(r=>release=r);async function* src(){await gate;yield new Uint8Array(1);}const task=s.put('a',src());await assert.rejects(s.close(),/busy/);release();await task;await s.close();assert.equal(b.used,0);});
test('failed deletion poisons storage and retains memory accounting until close',async()=>{const b=createBudget(32),backend=memoryBackend();backend.remove=async()=>{throw Error('delete fault');};const s=createTempStore({budget:b,backend,chunkBytes:4});await assert.rejects(s.put('a',[new Uint8Array(4),new Uint8Array(5)]),AggregateError);assert.equal(s.stats().poisoned,true);assert.equal(b.used,4);await assert.rejects(s.put('b',[]));await s.close();assert.equal(b.used,0);});
