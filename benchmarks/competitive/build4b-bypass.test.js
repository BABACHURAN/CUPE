import test from "node:test";
import assert from "node:assert/strict";
import {sauvolaRolling as candidate,sauvolaReference} from "../../src/image/sauvola.js";
import {sauvolaRolling as frozen} from "./build4a-frozen-sauvola.js";
import {makeFixture} from "./fixtures.js";
import {createRuntime} from "../../src/core/runtime.js";
test("Build 4B bypass: exact image parity at guard boundaries and varied content",async()=>{
 let cases=0,compared=0;
 for(const [w,h] of [[1,1],[2,7],[17,13],[33,33],[67,41]])for(const radius of [0,1,15,65535])for(const k of [0,Number.MIN_VALUE,.2,.34,1])for(const R of [64,127.5,127.999999999,128,128.000000001,256,Number.MIN_VALUE,Number.MAX_VALUE])for(const kind of ["uniform","gradient","edge","noise","shadowed"]){
  const {pixels}=makeFixture({width:w,height:h,seed:42,kind});
  const opts={radius,k,R,yieldRows:h,budgetBytes:64*1024*1024};
  const run=fn=>createRuntime({budgetBytes:opts.budgetBytes}).run(ctx=>fn(pixels,w,h,ctx,opts));
  const a=await run(candidate),b=await run(frozen),c=await run(sauvolaReference);
  assert.deepEqual(a.output,b.output,JSON.stringify({w,h,radius,k,R,kind}));
  assert.deepEqual(a.output,c.output,JSON.stringify({w,h,radius,k,R,kind}));
  assert.equal(a.peakTrackedBytes,w*h+16*w);
  cases++;compared+=2*w*h;
 }
 console.log("BUILD4B_PARITY "+JSON.stringify({cases,compared,mismatches:0}));
});
