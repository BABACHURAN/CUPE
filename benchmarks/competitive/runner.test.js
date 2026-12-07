import test from "node:test";
import assert from "node:assert/strict";
import {runBenchmark,sha256,comparePixels,scoreInk,summarize} from "./runner.js";

test("known SHA-256, parity and ink scores",async()=>{
  assert.equal(await sha256(new Uint8Array()),"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.deepEqual(comparePixels(Uint8Array.of(0,255),Uint8Array.of(0,0)),{comparedPixels:2,mismatchedPixels:1});
  assert.throws(()=>comparePixels(Uint8Array.of(0),Uint8Array.of(0,0)));
  assert.deepEqual(scoreInk(Uint8Array.of(0,0,255,255),Uint8Array.of(1,0,1,0)),
    {tp:1,fp:1,fn:1,tn:1,precision:.5,recall:.5,f1:.5});
  assert.throws(()=>scoreInk(Uint8Array.of(2),Uint8Array.of(1)));
  assert.equal(scoreInk(Uint8Array.of(255),Uint8Array.of(0)).f1,null);
});
test("median and interpolated IQR exclude errors but preserve count",()=>{
  assert.deepEqual(summarize([1,2,3,4].map(ms=>({status:"ok",ms})).concat({status:"error"})),
    {completed:4,failed:1,medianMs:2.5,iqrMs:1.5});
  assert.deepEqual(summarize([{status:"error"}]),{completed:0,failed:1,medianMs:null,iqrMs:null});
});
test("paired runner alternates order, separates warmups, records parity and allocation",async()=>{
  const events=[];
  const report=await runBenchmark({fixture:{kind:"shadowed",width:127,height:91,withMask:true},
    warmups:1,runs:3,onEvent:e=>events.push(e),revision:"test"});
  assert.equal(report.complete,true);
  assert.equal(report.revision,"test");
  assert.equal(report.rounds.length,4);
  assert.deepEqual(report.rounds.map(r=>r.order[0]),["rolling","banded","rolling","banded"]);
  assert.equal(events.length,8);
  assert.equal(report.summary.comparedRounds,3);
  assert.equal(report.summary.comparedPixels,127*91*3);
  assert.equal(report.summary.mismatchedPixels,0);
  assert.equal(report.summary.engines.rolling.completed,3);
  assert.equal(report.rounds[0].samples.rolling.ink,undefined);
  assert.equal(report.rounds[1].samples.rolling.trackedBytes,127*91+16*127);
  assert.equal(report.fixture.inputSha256.length,64);
  assert.equal(report.fixture.maskSha256.length,64);
  assert.equal(report.rounds[1].samples.rolling.ink.tp+report.rounds[1].samples.rolling.ink.fn+
    report.rounds[1].samples.rolling.ink.fp+report.rounds[1].samples.rolling.ink.tn,127*91);
});
test("budget failure remains in report, missing parity is not success",async()=>{
  const report=await runBenchmark({fixture:{kind:"edge",width:17,height:13},warmups:0,runs:2,budgetBytes:600});
  assert.equal(report.complete,false);
  assert.equal(report.summary.engines.banded.failed,2);
  assert.equal(report.summary.engines.rolling.completed,2);
  assert.equal(report.summary.comparedRounds,0);
  assert.equal(report.summary.mismatchedPixels,null);
});
test("invalid configuration and cancellation reject",async()=>{
  await assert.rejects(runBenchmark({runs:0}),RangeError);
  const c=new AbortController();
  c.abort(new Error("cancelled"));
  await assert.rejects(runBenchmark({signal:c.signal}),/cancelled/);
});
