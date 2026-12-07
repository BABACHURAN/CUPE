import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const data=JSON.parse(readFileSync(new URL("./reports/doxa-android-2026-12-07.json",import.meta.url),"utf8"));
const median=values=>{
  assert.ok(values.length>0);
  const sorted=[...values].sort((a,b)=>a-b);
  return (sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2;
};
test("published Android paired data reproduces frozen timing baselines",()=>{
  const expected=[[27.4,19.4],[422.3,230.4]];
  let compared=0;
  for(const [i,fixture] of data.paired.fixtures.entries()){
    assert.equal(fixture.rounds.length,data.paired.warmups+data.paired.runs);
    const rounds=fixture.rounds.slice(data.paired.warmups);
    assert.ok(rounds.every(([c,d])=>Number.isFinite(c)&&Number.isFinite(d)&&c>d&&d>0));
    for(let e=0;e<2;e++)assert.ok(Math.abs(median(rounds.map(r=>r[e]))-expected[i][e])<1e-9);
    assert.equal(fixture.measuredComparedPixels,fixture.width*fixture.height*rounds.length);
    assert.equal(fixture.mismatches,0);
    assert.equal(fixture.f1Both,1);
    compared+=fixture.measuredComparedPixels;
  }
  assert.equal(compared,135337600);
});
test("published isolated data reproduces conservative phase-aware PSS results",()=>{
  const increases={};
  for(const engine of ["cupe","doxa"]){
    const r=data.isolated[engine];
    assert.equal(r.samples.length,35);
    assert.equal(r.validSamples,35);
    assert.equal(r.operationMs.length,30);
    assert.equal(r.warmupMs.length,2);
    assert.ok(r.operationMs.every(x=>x>0&&x<data.isolated.periodMs));
    assert.ok(Math.abs(median(r.operationMs)-(engine==="cupe"?388.2:231.9))<1e-9);
    const [baseline,setup,start,end,cooldownEnd]=r.phaseOffsets;
    assert.ok(baseline<setup&&setup<start&&start<end&&end<cooldownEnd);
    assert.ok(Math.abs(end-start-60)<.001);
    let last=-1;
    for(const [t,duration,pss,rss] of r.samples){
      assert.ok(t>last&&duration>0&&pss>0&&rss>=pss);
      last=t;
    }
    const phase=(a,b)=>r.samples.filter(([t,d])=>t>=a&&t+d<=b).map(row=>row[2]);
    const idle=phase(baseline,setup),work=phase(start,end);
    const base=median(idle),med=median(work),max=Math.max(...work);
    assert.deepEqual(r.summary,{baselineSamples:idle.length,workloadSamples:work.length,idleMedianKiB:base,workloadMedianKiB:med,workloadMaxKiB:max,medianIncreaseKiB:med-base,sampledMaxIncreaseKiB:max-base});
    assert.equal(idle.length,3);assert.equal(work.length,16);
    increases[engine]=max-base;
  }
  assert.deepEqual(increases,{cupe:67693,doxa:114046});
  assert.equal((100*(1-increases.cupe/increases.doxa)).toFixed(1),"40.6");
});
