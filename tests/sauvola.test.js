import test from "node:test";
import assert from "node:assert/strict";
import {createRuntime} from "../src/core/runtime.js";
import {sauvolaBanded,sauvolaReference,planSauvola,sauvolaRolling,sauvolaRollingLegacy,planRollingSauvola} from "../src/image/sauvola.js";

function naive(input,w,h,{radius:r,k=.2,R=128}){
 const out=new Uint8Array(input.length);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let s=0,q=0,n=0;
  for(let j=Math.max(0,y-r);j<=Math.min(h-1,y+r);j++)
   for(let i=Math.max(0,x-r);i<=Math.min(w-1,x+r);i++){
    const v=input[j*w+i];s+=v;q+=v*v;n++;
   }
  const m=s/n,sd=Math.sqrt(Math.max(0,q/n-m*m));
  out[y*w+x]=input[y*w+x]>m*(1+k*(sd/R-1))?255:0;
 }
 return out;
}
test("exact parity against independent direct-window oracle across seams and edges",async()=>{
 let seed=123;
 for(const [w,h] of [[1,1],[1,11],[13,1],[19,23],[32,35]]){
  for(const input of [new Uint8Array(w*h),new Uint8Array(w*h).fill(255),Uint8Array.from({length:w*h},(_,i)=>i%2?255:0),Uint8Array.from({length:w*h},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;})]){
   const original=input.slice();
   for(const radius of [0,1,4,40]){
    const opts={radius};const expected=naive(input,w,h,opts);
    const ref=await createRuntime().run(ctx=>sauvolaReference(input,w,h,ctx,opts));
    assert.deepEqual(ref.output,expected);
    const rolling=await createRuntime().run(ctx=>sauvolaRolling(input,w,h,ctx,opts));
    assert.deepEqual(rolling.output,expected);
    for(const maxBandRows of [1,3,7,h]){
     const result=await createRuntime().run(ctx=>sauvolaBanded(input,w,h,ctx,{...opts,maxBandRows}));
     assert.deepEqual(result.output,expected);
    }
   }
   assert.deepEqual(input,original);
  }
 }
});
test("adaptive budget and exact tracked peak",async()=>{
 const w=101,h=120,radius=5,budgetBytes=50000;
 const p=planSauvola(w,h,radius,budgetBytes);
 assert.ok(p.bandRows<h);assert.ok(p.trackedBytes<=budgetBytes);
 const input=new Uint8Array(w*h).fill(150);
 const result=await createRuntime({budgetBytes}).run(ctx=>sauvolaBanded(input,w,h,ctx,{radius,budgetBytes}));
 assert.equal(result.peakTrackedBytes,p.trackedBytes);
 assert.deepEqual(result.output,naive(input,w,h,{radius}));
 await assert.rejects(createRuntime({budgetBytes}).run(ctx=>sauvolaReference(input,w,h,ctx,{radius,budgetBytes})),RangeError);
 assert.throws(()=>planSauvola(w,h,radius,100),RangeError);
});
test("cancellation, progress, cleanup and invalid inputs",async()=>{
 const runtime=createRuntime(),c=new AbortController(),input=new Uint8Array(100);
 await assert.rejects(runtime.run(ctx=>sauvolaBanded(input,10,10,ctx,{maxBandRows:2}),{signal:c.signal,onProgress:()=>c.abort()}),{name:"AbortError"});
 const progress=[];
 await runtime.run(ctx=>sauvolaBanded(input,10,10,ctx,{maxBandRows:3}),{onProgress:v=>progress.push(v)});
 assert.deepEqual(progress,[.3,.6,.9,1]);
 await assert.rejects(runtime.run(ctx=>sauvolaBanded(input,9,10,ctx)),RangeError);
 await assert.rejects(runtime.run(ctx=>sauvolaBanded(input,10,10,ctx,{radius:-1})),RangeError);
});

test("rolling oracle parity with varied sensitivity and radius",async()=>{
 let seed=123456;
 for(const [w,h] of [[7,19],[21,5],[33,37]]) {
  const input=Uint8ClampedArray.from({length:w*h},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;});
  for(const radius of [0,1,15,65535])for(const k of [0,.2,.5,1])for(const R of [32,128,255]){
   const opts={radius,k,R};
   const actual=await createRuntime().run(ctx=>sauvolaRolling(input,w,h,ctx,opts));
   assert.deepEqual(actual.output,naive(input,w,h,opts));
  }
 }
});
test("rolling budget, cancellation and recovery",async()=>{
 const w=3072,h=4080,p=planRollingSauvola(w,h,16*1048576);
 assert.equal(p.trackedBytes,12582912);
 assert.equal(p.scratchBytes,49152);
 assert.throws(()=>planRollingSauvola(w,h,p.trackedBytes-1),RangeError);
 const input=new Uint8Array(100).fill(125),plan=planRollingSauvola(10,10,260);
 const runtime=createRuntime({budgetBytes:260}),c=new AbortController();
 await assert.rejects(runtime.run(ctx=>sauvolaRolling(input,10,10,ctx,{yieldRows:2}),{signal:c.signal,onProgress:()=>c.abort()}),{name:"AbortError"});
 const progress=[];
 const result=await runtime.run(ctx=>sauvolaRolling(input,10,10,ctx,{yieldRows:3,budgetBytes:260}),{onProgress:v=>progress.push(v)});
 assert.equal(result.peakTrackedBytes,plan.trackedBytes);assert.deepEqual(progress,[.3,.6,.9,1]);assert.deepEqual(result.output,naive(input,10,10,{radius:15}));
 assert.deepEqual(input,new Uint8Array(100).fill(125));
 await assert.rejects(runtime.run(ctx=>sauvolaRolling(input,10,10,ctx,{yieldRows:0})),RangeError);
});

test("optimized rolling covers narrow and overlapping edge regions",async()=>{
 for(let w=1;w<=17;w++)for(const h of [1,3,13]){
  const input=Uint8Array.from({length:w*h},(_,i)=>(i*73+(i%7)*13)&255);
  for(const radius of [0,1,Math.floor(w/2),Math.ceil(w/2),w,w+1]){
   const opts={radius,k:.2,R:128};
   const a=await createRuntime().run(ctx=>sauvolaRolling(input,w,h,ctx,opts));
   const b=await createRuntime().run(ctx=>sauvolaRollingLegacy(input,w,h,ctx,opts));
   assert.deepEqual(a.output,naive(input,w,h,opts));
   assert.deepEqual(a.output,b.output);
   assert.equal(a.peakTrackedBytes,b.peakTrackedBytes);
  }
 }
});
test("time-based scheduler preserves results and progress",async()=>{
 const w=200,h=500,input=Uint8Array.from({length:w*h},(_,i)=>i&255),progress=[];
 const a=await createRuntime().run(ctx=>sauvolaRolling(input,w,h,ctx,{sliceMs:1}),{onProgress:p=>progress.push(p)});
 const b=await createRuntime().run(ctx=>sauvolaReference(input,w,h,ctx));
 assert.deepEqual(a.output,b.output);assert.equal(progress.at(-1),1);
 assert.ok(progress.every((p,i)=>i===0||p>progress[i-1]));
 await assert.rejects(createRuntime().run(ctx=>sauvolaRolling(input,w,h,ctx,{sliceMs:0})),RangeError);
});
