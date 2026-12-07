import test from "node:test";
import assert from "node:assert/strict";
import {makeFixture,FIXTURE_KINDS} from "./fixtures.js";
import {comparePixels} from "./runner.js";
import {threshold,sauvolaShortcutCandidate} from "./shortcut-candidate.js";
import {sauvolaRolling,sauvolaReference} from "../../src/image/sauvola.js";
import {createRuntime} from "../../src/core/runtime.js";
const run=(fn,p,w,h,opts={},budgetBytes=64*1024*1024)=>createRuntime({budgetBytes}).run(ctx=>fn(p,w,h,ctx,{...opts,budgetBytes}));
test("threshold shortcuts match rolling and reference across clipped edges and parameters",async()=>{
 for(const kind of FIXTURE_KINDS)for(const [w,h] of [[1,1],[1,37],[37,1],[17,13],[47,39]])for(const radius of [0,1,15,32,65535]){
  const {pixels}=makeFixture({kind,width:w,height:h,seed:42});
  for(const [k,R] of [[.2,128],[0,128],[1,128],[1,64],[.2,Number.MIN_VALUE],[.6,256]]){
   const opts={radius,k,R,yieldRows:h};
   const a=await run(sauvolaShortcutCandidate,pixels,w,h,opts);
   const b=await run(sauvolaRolling,pixels,w,h,opts);
   const c=await run(sauvolaReference,pixels,w,h,opts);
   assert.equal(comparePixels(a.output,b.output).mismatchedPixels,0);
   assert.equal(comparePixels(a.output,c.output).mismatchedPixels,0);
   assert.equal(a.peakTrackedBytes,w*h+16*w);
  }
 }
});
test("threshold bounds preserve original floating arithmetic across two-point populations",()=>{
 for(let a=0;a<256;a+=3)for(let b=0;b<256;b+=5)for(const [na,nb] of [[1,1],[1,30],[30,1],[480,481]]){
  const n=na+nb,sum=na*a+nb*b,square=na*a*a+nb*b*b,mean=sum/n;
  for(const [k,R] of [[0,128],[.2,128],[1,128],[.6,256],[.2,64],[0,Number.MIN_VALUE]]){
   const std=Math.sqrt(Math.max(0,square/n-mean*mean)),limit=mean*(1+k*(std/R-1));
   for(const v of new Set([0,255,a,b,Math.floor(mean),Math.ceil(mean),Math.floor(mean*(1-k)),Math.ceil(mean*(1-k)),Math.floor(limit),Math.ceil(limit)])){
    if(Number.isInteger(v)&&v>=0&&v<=255)assert.equal(threshold(v,sum,square,n,k,R),v>limit?255:0);
   }
  }
 }
});
test("candidate tracks budget, progress and cancellation; runtime reusable",async()=>{
 const w=47,h=39,pixels=new Uint8Array(w*h).fill(255),budget=w*h+16*w;
 await assert.rejects(run(sauvolaShortcutCandidate,pixels,w,h,{},budget-1),RangeError);
 const r=createRuntime({budgetBytes:budget}),controller=new AbortController();
 await assert.rejects(r.run(ctx=>sauvolaShortcutCandidate(pixels,w,h,ctx,{budgetBytes:budget,yieldRows:1}),{signal:controller.signal,onProgress:()=>controller.abort()}),{name:"AbortError"});
 let last=0;
 const result=await r.run(ctx=>sauvolaShortcutCandidate(pixels,w,h,ctx,{budgetBytes:budget,yieldRows:h}),{onProgress:p=>{assert.ok(p>=last);last=p;}});
 assert.equal(last,1);assert.equal(result.peakTrackedBytes,budget);
 await assert.rejects(run(sauvolaShortcutCandidate,pixels,w,h,{radius:-1}),RangeError);
});
