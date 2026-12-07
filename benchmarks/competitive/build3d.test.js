import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {runDiagnostic,ORDERS,BLOBS} from "./build3d-runner.js";
test("3D: frozen sources and balanced order",async()=>{
 const names=Object.keys(BLOBS),paths=["alpha3-frozen-sauvola.js","build21-frozen-sauvola.js","build21-aa-sauvola.js","build3-frozen-sauvola.js"];
 for(let i=0;i<names.length;i++){
  const b=await readFile(new URL(paths[i],import.meta.url));
  assert.equal(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),BLOBS[names[i]]);
 }
 for(let p=0;p<4;p++)assert.equal(new Set(ORDERS.map(r=>r[p])).size,4);
 const adj=ORDERS.flatMap(r=>r.slice(1).map((n,i)=>r[i]+"/"+n));
 assert.equal(adj.length,12);assert.equal(new Set(adj).size,12);
});
test("3D: all scheduling modes, exact output and A/A controls",async()=>{
 const original=globalThis.setTimeout;
 for(const [offset,mode] of ["cooperative","no-yield","instrumented"].entries()){
  const r=await runDiagnostic({mode,offset,warmups:4,runs:4});
  assert.equal(r.complete,true,r.error);assert.equal(r.summary.measuredComplete,4);
  assert.equal(r.summary.comparedPixels,12000000);assert.equal(r.summary.mismatchedPixels,0);
  assert.equal(r.fixture.inputSha256,"2dd9695d1e71d26f29e00d213384e7ccadbdb7ee83465933724efc37e4ec5e05");
  for(const row of r.rounds)for(const s of Object.values(row.samples)){
   assert.equal(s.trackedBytes,1016000);
   if(mode==="instrumented"){assert.ok(s.yieldCount>=0&&s.yieldWaitMs>=0);assert.ok(Number.isFinite(s.wallMinusWaitMs));}
   else assert.equal(s.yieldCount,undefined);
  }
  assert.equal(globalThis.setTimeout,original);
  console.log("BUILD3D_TEST "+JSON.stringify({mode,summary:r.summary}));
 }
});
