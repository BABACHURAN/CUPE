import test from 'node:test';
import assert from 'node:assert/strict';
import {createBudget,runBounded} from './bounded-runtime.mjs';

test('leases are counted and releases idempotent',()=>{
  const b=createBudget(10),l=b.reserve(7);
  assert.equal(b.used,7);assert.equal(b.peak,7);
  l.release();l.release();assert.equal(b.used,0);assert.equal(b.outstanding,0);
});
test('invalid sizes and overflow',()=>{
  const b=createBudget(10);
  for(const n of [-1,11,NaN,1.5])assert.throws(()=>b.reserve(n),RangeError);
});
test('close detects and releases outstanding leases',()=>{
  const b=createBudget(10);b.reserve(5);assert.equal(b.close(),1);
  assert.equal(b.used,0);assert.throws(()=>b.reserve(1));
});
test('500 weighted tasks respect budget',async()=>{
  const b=createBudget(10);let count=0;
  const r=await runBounded(Array.from({length:500},(_,i)=>i),{
    budget:b,concurrency:4,estimate:i=>i%2?6:4,
    run:async(i,ctx)=>{assert.equal(ctx.lease,undefined);return i;},
    onResult:async()=>{assert.ok(b.used<=10);count++;}
  });
  assert.equal(count,500);assert.equal(r.completed,500);
  assert.ok(r.peakTrackedBytes<=10);assert.equal(b.used,0);
});
test('oversized task rejected before execution',async()=>{
  const b=createBudget(10);
  await assert.rejects(runBounded([11],{budget:b,estimate:x=>x,run:async()=>assert.fail()}),RangeError);
  assert.equal(b.used,0);
});
test('failure drains admitted work and closes iterator',async()=>{
  const b=createBudget(10);let closed=false;
  function* source(){try{for(let i=0;i<100;i++)yield i;}finally{closed=true;}}
  await assert.rejects(runBounded(source(),{budget:b,concurrency:2,estimate:()=>5,
    run:async i=>{if(i===0)throw Error('fault');return i;}}),/fault/);
  assert.ok(closed);assert.equal(b.used,0);
});
test('cooperative cancellation',async()=>{
  const b=createBudget(10),controller=new AbortController();
  await assert.rejects(runBounded([1,2,3],{budget:b,signal:controller.signal,
    estimate:()=>5,run:async()=>controller.abort()}),{name:'AbortError'});
  assert.equal(b.used,0);
});
test('sink failure cleans leases',async()=>{
  const b=createBudget(10);
  await assert.rejects(runBounded([1,2],{budget:b,estimate:()=>5,
    run:async x=>x,onResult:async()=>{throw Error('sink');}}),/sink/);
  assert.equal(b.used,0);
});
