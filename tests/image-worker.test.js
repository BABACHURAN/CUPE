import test from "node:test";
import assert from "node:assert/strict";
const M=1048576;
let events=[];
globalThis.self={postMessage(message){events.push(message);}};
await import("../image-lab/worker.js");
async function run(overrides={}){
 events=[];
 const w=overrides.w??23,h=overrides.h??35;
 const input=Uint8Array.from({length:w*h},(_,i)=>(i*73+i%11*17)&255).buffer;
 await self.onmessage({data:{w,h,input,engine:"both",budget:M,reference:M,radius:3,k:.2,runs:3,...overrides}});
 return events.at(-1);
}
test("three-engine worker yields exact pairwise parity and allocation reports",async()=>{
 const result=await run();
 assert.equal(result.type,"done",result.message);
 const r=result.report;
 assert.equal(r.build,5);assert.equal(r.primary,"rolling");
 assert.equal(r.referenceStatus,"compared");
 assert.deepEqual(r.mismatchesByPair,{rollingVsBanded:0,rollingVsReference:0});
 assert.equal(r.mismatchedPixelsAcrossRuns,0);
 for(const mode of ["rolling","banded","reference"])assert.equal(r.samples[mode].length,3);
 assert.equal(r.samples.rolling[0].trackedBytes,23*35+16*23);
 assert.equal(result.output.byteLength,23*35);
});
test("rolling-only works when a band cannot fit and parity is not claimed",async()=>{
 const result=await run({engine:"rolling",budget:1200,reference:0,runs:1});
 assert.equal(result.type,"done",result.message);
 assert.equal(result.report.mismatchedPixelsAcrossRuns,null);
 assert.equal(result.report.samples.rolling[0].trackedBytes,1173);
 assert.equal(result.report.bandRows,null);
});
test("explicit full-frame budget skip",async()=>{
 const result=await run({engine:"both",reference:100,runs:1});
 assert.equal(result.type,"done",result.message);
 assert.match(result.report.referenceStatus,/skipped/);
 assert.deepEqual(result.report.mismatchesByPair,{rollingVsBanded:0});
});

test("controlled optimized vs legacy rolling comparison",async()=>{
 const result=await run({engine:"compareRolling",reference:0,runs:3});
 assert.equal(result.type,"done",result.message);
 assert.deepEqual(result.report.mismatchesByPair,{rollingVsLegacy:0});
 assert.equal(result.report.samples.legacy.length,3);
 assert.equal(result.report.samples.rolling.length,3);
 assert.equal(result.report.samples.legacy[0].trackedBytes,result.report.samples.rolling[0].trackedBytes);
});
