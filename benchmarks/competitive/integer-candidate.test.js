import test from "node:test";
import assert from "node:assert/strict";
import {makeFixture,FIXTURE_KINDS} from "./fixtures.js";
import {comparePixels} from "./runner.js";
import {planIntegerColumns,sauvolaIntegerCandidate} from "./integer-candidate.js";
import {sauvolaRolling,sauvolaReference} from "../../src/image/sauvola.js";
import {createRuntime} from "../../src/core/runtime.js";
const run=(fn,p,w,h,opts={},budgetBytes=64*1024*1024)=>createRuntime({budgetBytes}).run(ctx=>fn(p,w,h,ctx,{...opts,budgetBytes}));
test("integer columns match rolling and reference across clipped edges and parameters",async()=>{
 for(const kind of FIXTURE_KINDS)for(const [w,h] of [[1,1],[1,37],[37,1],[17,13],[47,39]])for(const radius of [0,1,15,32,65535]){
  const {pixels}=makeFixture({kind,width:w,height:h,seed:42});
  for(const [k,R] of [[.2,128],[0,128],[1,64]]){
   const opts={radius,k,R,yieldRows:h};
   const a=await run(sauvolaIntegerCandidate,pixels,w,h,opts);
   const b=await run(sauvolaRolling,pixels,w,h,opts);
   const c=await run(sauvolaReference,pixels,w,h,opts);
   assert.equal(comparePixels(a.output,b.output).mismatchedPixels,0);
   assert.equal(comparePixels(a.output,c.output).mismatchedPixels,0);
   assert.equal(a.peakTrackedBytes,w*h+8*w);
  }
 }
});
test("uint32 boundary and fallback are exact for worst-case columns",async()=>{
 assert.equal(planIntegerColumns(1,66051,65535).columnType,"uint32");
 assert.equal(planIntegerColumns(1,66052,65535).columnType,"float64");
 for(const h of [66051,66052]){
  const pixels=new Uint8Array(h).fill(255);
  pixels[0]=0;pixels[h-1]=1;
  const opts={radius:65535,k:.2,R:128,yieldRows:h};
  const a=await run(sauvolaIntegerCandidate,pixels,1,h,opts);
  const b=await run(sauvolaRolling,pixels,1,h,opts);
  assert.equal(comparePixels(a.output,b.output).mismatchedPixels,0);
  assert.equal(a.peakTrackedBytes,h+(h===66051?8:16));
 }
});
test("candidate tracks budget, progress and cancellation; runtime reusable",async()=>{
 const w=47,h=39,pixels=new Uint8Array(w*h).fill(255),budget=w*h+8*w;
 assert.throws(()=>planIntegerColumns(w,h,15,budget-1),RangeError);
 const r=createRuntime({budgetBytes:budget}),controller=new AbortController();
 await assert.rejects(r.run(ctx=>sauvolaIntegerCandidate(pixels,w,h,ctx,{budgetBytes:budget,yieldRows:1}),{signal:controller.signal,onProgress:()=>controller.abort()}),{name:"AbortError"});
 let last=0;
 const result=await r.run(ctx=>sauvolaIntegerCandidate(pixels,w,h,ctx,{budgetBytes:budget,yieldRows:h}),{onProgress:p=>{assert.ok(p>=last);last=p;}});
 assert.equal(last,1);assert.equal(result.peakTrackedBytes,budget);
 await assert.rejects(run(sauvolaIntegerCandidate,pixels,w,h,{radius:-1}),RangeError);
});
