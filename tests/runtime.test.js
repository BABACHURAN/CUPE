import test from "node:test";
import assert from "node:assert/strict";
import { createRuntime } from "../src/core/runtime.js";
import { compare } from "../benchmarks/runner.js";
test("budget and idempotent release", async () => {
 const runtime = createRuntime({budgetBytes: 8});
 const result = await runtime.run(({reserve}) => {
   const release = reserve(8);
   assert.throws(() => reserve(1), RangeError);
   release(); release(); reserve(4); return 42;
 });
 assert.deepEqual(result, {output:42, peakTrackedBytes:8});
});
test("failure and cancellation permit next job", async () => {
 const runtime = createRuntime();
 await assert.rejects(runtime.run(({reserve})=>{reserve(10); throw Error("failure")}));
 const c = new AbortController();
 await assert.rejects(runtime.run(()=>{c.abort();}, {signal:c.signal}), {name:"AbortError"});
 assert.equal((await runtime.run(()=>1)).output,1);
});
test("concurrent jobs rejected", async () => {
 const runtime=createRuntime(); let finish;
 const first=runtime.run(()=>new Promise(resolve=>{finish=resolve;}));
 await assert.rejects(runtime.run(()=>0), /active/);
 finish(); await first;
});
test("benchmark alternates order", async () => {
 const order=[];
 const report=await compare({runs:2,baseline:()=>order.push("b"),candidate:()=>order.push("c")});
 assert.deepEqual(order,["b","c","c","b"]);
 assert.equal(report.samplesMs.baseline.length,2);
});
