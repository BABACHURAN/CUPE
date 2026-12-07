import test from "node:test";
import assert from "node:assert/strict";
import {makeFixture} from "../benchmarks/competitive/fixtures.js";
import {runScan,compareScans,scan} from "./engine.js";
import {createRuntime} from "../src/core/runtime.js";
test("Alpha4 scan lab: compare real pipeline modes and exact row parity",async()=>{
 for(const [w,h,kind] of [[1,1,"uniform"],[1003,129,"shadowed"],[1500,2000,"noise"]]){
 const {pixels:gray}=makeFixture({width:w,height:h,kind,seed:42});
 const r=await runScan({gray,w,h,runs:2,mode:"compare"});assert.equal(r.report.complete,true);assert.equal(r.report.summary.mismatchedPixels,0);assert.equal(r.report.summary.comparedPixels,2*w*h);assert.equal((await r.blob.slice(24,25).arrayBuffer()).byteLength,1);assert.equal(new Uint8Array(await r.blob.slice(24,25).arrayBuffer())[0],1);
 const y=await runScan({gray,w,h,runs:1,mode:"Y16"});assert.equal(new Uint8Array(await y.blob.slice(24,25).arrayBuffer())[0],8);assert.equal((await compareScans(y.blob,r.blob,w,h)).mismatchedPixels,0);
 }
});
test("Alpha4 verifier detects different decoded pixels",async()=>{
 const w=17,h=33,a=new Uint8Array(w*h).fill(0),b=new Uint8Array(w*h).fill(255),opts={radius:15,k:.2,R:128,budgetBytes:67108864};
 const x=await createRuntime().run(ctx=>scan(a,w,h,ctx,opts,"Y16"));const y=await createRuntime().run(ctx=>scan(b,w,h,ctx,opts,"P32"));
 assert.equal((await compareScans(x.output.blob,y.output.blob,w,h)).mismatchedPixels,w*h);
});
