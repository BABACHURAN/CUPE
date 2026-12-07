import test from "node:test";
import assert from "node:assert/strict";
import {makeFixture} from "./fixtures.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling as a,sauvolaReference} from "../../src/image/sauvola.js";
import {sauvolaRolling as c} from "./build4c-sauvola.js";
import {createRollingSession} from "./build4d-sauvola.js";
import {sauvolaRollingRows} from "./build4e-sauvola.js";
import {pipeline,unpackPng} from "./build4ce-runner.js";
import {planPngExport} from "../../src/image/png.js";
const budgetBytes=64*1024*1024;
const run=(fn,signal)=>createRuntime({budgetBytes}).run(fn,{signal});
test("4C, 4D, 4E: exact pixel parity with reference and repeated scratch reuse",async()=>{
 const pool=createRollingSession();let cases=0,compared=0;
 try{
 for(const [w,h] of [[1,1],[2,7],[17,13],[33,33],[67,41]])for(const radius of [0,1,15,65535])for(const k of [0,.2,1])for(const R of [64,128,256,Number.MIN_VALUE,Number.MAX_VALUE])for(const kind of ["uniform","gradient","edge","noise","shadowed"]){
  const {pixels}=makeFixture({kind,width:w,height:h,seed:42}),opts={radius,k,R,yieldRows:h,budgetBytes};
  const expected=(await run(ctx=>sauvolaReference(pixels,w,h,ctx,opts))).output;
  const rc=await run(ctx=>c(pixels,w,h,ctx,opts)),rd=await run(ctx=>pool.run(pixels,w,h,ctx,opts));
  const re=await run(async ctx=>{const out=new Uint8Array(w*h);let y=0;for await(const row of sauvolaRollingRows(pixels,w,h,ctx,opts))out.set(row,y++*w);assert.equal(y,h);return out;});
  for(const result of [rc,rd,re])assert.deepEqual(result.output,expected,JSON.stringify({w,h,radius,k,R,kind}));
  assert.equal(rc.peakTrackedBytes,w*h+16*w);assert.equal(rd.peakTrackedBytes,w*h+16*w);assert.equal(re.peakTrackedBytes,17*w);assert.equal(pool.retainedBytes,16*w);
  cases++;compared+=3*w*h;
 }
 }finally{pool.dispose();}
 assert.equal(pool.retainedBytes,0);console.log("BUILD4CE_PARITY "+JSON.stringify({cases,compared}));
});
test("4D: outputs do not alias, cancellation permits reuse, bounded retention",async()=>{
 const pool=createRollingSession({maxWidth:32}),w=17,h=23,opts={radius:3,k:.2,R:128,budgetBytes,yieldRows:1};
 const x=new Uint8Array(w*h),y=x.map(()=>255);
 const first=await run(ctx=>pool.run(x,w,h,ctx,opts));const snapshot=first.output.slice();
 await run(ctx=>pool.run(y,w,h,ctx,opts));assert.deepEqual(first.output,snapshot);
 const controller=new AbortController();await assert.rejects(createRuntime({budgetBytes}).run(ctx=>pool.run(y,w,h,ctx,opts),{signal:controller.signal,onProgress:()=>controller.abort()}));
 const again=await run(ctx=>pool.run(y,w,h,ctx,opts));assert.deepEqual(again.output,(await run(ctx=>a(y,w,h,ctx,opts))).output);
 await assert.rejects(run(ctx=>pool.run(new Uint8Array(33),33,1,ctx,opts)));
 pool.dispose();assert.equal(pool.retainedBytes,0);
});
test("4E: decoded PNG exact parity, bounded tracked staging, abort and retry",async()=>{
 for(const [w,h] of [[1,1],[17,13],[1000,127]])for(const kind of ["shadowed","noise","uniform"]){
 const {pixels}=makeFixture({kind,width:w,height:h,seed:42}),opts={radius:15,k:.2,R:128,budgetBytes};
 const expected=(await run(ctx=>a(pixels,w,h,ctx,opts))).output;
 const baseline=await run(ctx=>pipeline("4A+PNG",pixels,w,h,ctx,opts)),candidate=await run(ctx=>pipeline("4E",pixels,w,h,ctx,opts));
 assert.deepEqual(await unpackPng(baseline.output.blob,w,h),expected);assert.deepEqual(await unpackPng(candidate.output.blob,w,h),expected);
 assert.equal(candidate.peakTrackedBytes,17*w+planPngExport(w,h).maxRawBlockBytes);
 }
 const w=100,h=100,pixels=new Uint8Array(w*h),controller=new AbortController();
 const runtime=createRuntime({budgetBytes});
 await assert.rejects(runtime.run(ctx=>pipeline("4E",pixels,w,h,ctx),{signal:controller.signal,onProgress:()=>controller.abort()}));
 const retry=await runtime.run(ctx=>pipeline("4E",pixels,w,h,ctx));assert.equal((await unpackPng(retry.output.blob,w,h)).length,w*h);
 await assert.rejects(createRuntime({budgetBytes:16*w}).run(ctx=>pipeline("4E",pixels,w,h,ctx)));
});
