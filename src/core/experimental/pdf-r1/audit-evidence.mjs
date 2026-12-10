// Audits archived benchmark evidence; does not rerun QPDF or rendering.
import {readFile} from 'node:fs/promises';
function audit(d){
 const check=(ok,msg)=>{if(!ok)throw Error(msg)};
 const modes=["legacy","fast","balanced","maximum"],bad=new Set(["encrypted.pdf","truncated.pdf"]),names=new Set(),summ=new Map(),acceptedPairs=new Set(),hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 const median=a=>{a=[...a].sort((a,b)=>a-b);return a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2};
 let accepted=0,rejected=0,comparisons=0,r1Comparisons=0,peak=0;
 const rounds=d.environment.rounds;check(Number.isInteger(rounds)&&rounds>0,"invalid rounds");
 for(const s of d.summary){check(!summ.has(s.fixture),"duplicate summary");summ.set(s.fixture,s)}
 for(const f of d.runs){
  check(!names.has(f.fixture),"duplicate fixture");names.add(f.fixture);
  check(hash(f.inputSha256)&&Number.isSafeInteger(f.inputBytes)&&f.inputBytes>0,"bad input");
  check(f.runs.length===rounds*modes.length,"wrong run count "+f.fixture);
  const seen=new Set();
  for(const row of f.runs){
   const key=row.config+":"+row.trial;
   check(modes.includes(row.config)&&Number.isInteger(row.trial)&&row.trial>=0&&row.trial<rounds&&!seen.has(key),"invalid or duplicate trial "+f.fixture);seen.add(key);
   if(bad.has(f.fixture)){check(row.rejected===true&&typeof row.error==="string"&&row.error.length>0,"expected rejection "+f.fixture);rejected++;continue}
   check(!row.rejected&&Number.isFinite(row.ms)&&row.ms>=0&&Number.isSafeInteger(row.outputBytes)&&row.outputBytes>=5&&row.outputBytes<=f.inputBytes&&hash(row.sha256),"invalid accepted output "+f.fixture);
   check(row.workersRemaining===0&&row.reservationsRemaining===0,"cleanup leak "+f.fixture);
   check(Number.isSafeInteger(row.peakWasmBytes)&&row.peakWasmBytes>0&&Number.isSafeInteger(row.peakReservedBytes)&&row.peakReservedBytes>0,"missing memory evidence");
   if(row.config!=="legacy"){check(row.peakWasmBytes<=160*1048576&&row.peakReservedBytes<=256*1048576,"R1 budget exceeded");peak=Math.max(peak,row.peakWasmBytes)}
   if(row.route==="original")check(row.outputBytes===f.inputBytes&&row.sha256===f.inputSha256,"original changed");
   else check(row.outputBytes<f.inputBytes,"candidate not smaller");
   if(f.fixture==="annotated.pdf")check(row.route==="original","protected fixture rewritten");
   accepted++;acceptedPairs.add(f.fixture+":"+row.config);
  }
  if(bad.has(f.fixture)){check(!summ.has(f.fixture),"rejected fixture summarized");continue}
  const s=summ.get(f.fixture);check(s&&s.inputBytes===f.inputBytes,"missing summary");
  for(const mode of modes){const rows=f.runs.filter(x=>x.config===mode),m=s.modes[mode];check(m&&Math.abs(median(rows.map(x=>x.ms))-m.ms)<1e-8&&median(rows.map(x=>x.outputBytes))===m.bytes&&rows.every(x=>x.route===m.route),"summary mismatch "+f.fixture+" "+mode)}
  check(s.modes.maximum.bytes===s.modes.legacy.bytes,"reference size mismatch "+f.fixture);
  summ.delete(f.fixture);
 }
 check(summ.size===0&&[...bad].every(x=>names.has(x)),"missing fixture or orphan summary");
 const pairs=new Set();
 for(const v of d.validation.records){const k=v.fixture+":"+v.config;check(acceptedPairs.has(k)&&!pairs.has(k),"bad visual record");pairs.add(k);check(Number.isSafeInteger(v.pages)&&v.pages>0&&v.metadata===true&&["geometry","text","image_pixels","render"].every(x=>v.checks[x]===true),"visual validation failure");if(v.fixture==="annotated.pdf")check(v.sourceIdentical===true,"protected bytes mismatch");comparisons+=v.pages;if(v.config!=="legacy")r1Comparisons+=v.pages}
 check(pairs.size===acceptedPairs.size&&comparisons===d.validation.pageComparisons,"incomplete renderer records");
 check(d.tests.passed===d.tests.historical+d.tests.new&&d.tests.failed===0&&d.tests.skipped===0,"test totals inconsistent");
 return {fixtures:names.size,rounds,accepted,rejected,comparisons,r1Comparisons,peakR1WasmBytes:peak,recordedRegressionPasses:d.tests.passed};
}
const data=JSON.parse(await readFile(new URL('./r1-results.json',import.meta.url),'utf8'));
console.log(JSON.stringify({evidenceAudit:audit(data)},null,2));
const mutations=[["duplicate trial",x=>x.runs[0].runs[1]=x.runs[0].runs[0]],
["output growth",x=>x.runs[0].runs[0].outputBytes=x.runs[0].inputBytes+1],
["worker leak",x=>x.runs[0].runs[0].workersRemaining=1],
["visual failure",x=>x.validation.records[0].checks.render=false],
["missing visual record",x=>x.validation.records.pop()],
["incorrect median",x=>x.summary[0].modes.maximum.ms+=10],
["protected file changed",x=>x.runs.find(y=>y.fixture==="annotated.pdf").runs[0].sha256="a".repeat(64)],
["unexpected acceptance",x=>x.runs.find(y=>y.fixture==="encrypted.pdf").runs[0].rejected=false]];
for(const [name,mutate] of mutations){const copy=JSON.parse(JSON.stringify(data));mutate(copy);let rejected=false;try{audit(copy)}catch{rejected=true}if(!rejected)throw Error('Mutation escaped: '+name);console.log('PASS negative: '+name)}
