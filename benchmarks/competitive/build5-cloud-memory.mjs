// Chrome DevTools Protocol via debugging pipe, no npm dependencies.
import {spawn} from "node:child_process";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const dir=await mkdtemp(join(tmpdir(),"cbs-chrome-"));
const chrome=spawn(process.env.CHROME_BIN??"google-chrome",["--headless=new","--no-sandbox","--disable-dev-shm-usage","--no-first-run","--no-default-browser-check","--remote-debugging-pipe","--user-data-dir="+dir,"about:blank"],{stdio:["ignore","ignore","inherit","pipe","pipe"]});
let seq=0,buffer="",sessionId;
const pending=new Map();
const rejectAll=error=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(error);}pending.clear();};
chrome.on("error",rejectAll);
chrome.on("exit",(code,signal)=>rejectAll(Error("Chrome exited "+code+" "+signal)));
chrome.stdio[3].on("error",rejectAll);
chrome.stdio[4].on("error",rejectAll);
chrome.stdio[4].setEncoding("utf8");
chrome.stdio[4].on("data",chunk=>{
  buffer+=chunk;
  let end;
  while((end=buffer.indexOf("\0"))>=0){
    const line=buffer.slice(0,end);buffer=buffer.slice(end+1);
    if(!line)continue;
    const r=JSON.parse(line),p=pending.get(r.id);
    if(p){pending.delete(r.id);clearTimeout(p.timer);if(r.error)p.reject(Error(r.error.message));else p.resolve(r.result);}
  }
});
const cdp=(method,params={},session)=>new Promise((resolve,reject)=>{
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);
  pending.set(id,{resolve,reject,timer});
  chrome.stdio[3].write(JSON.stringify({id,method,params,...(session?{sessionId:session}:{})})+"\0");
});

const name=process.argv[2],repeat=Number(process.argv[3]);
assert.ok(["4a","5"].includes(name));
assert.ok([1,2,3,4].includes(repeat));
const {readFileSync,writeFileSync,mkdirSync}=await import("node:fs");
const {execFileSync}=await import("node:child_process");
const {cpus,totalmem,release}=await import("node:os");
const root="http://127.0.0.1:8080/benchmarks/competitive/";
const expectedTracked=name==="4a"?12598293:113685;
let phase="startup",sampler=null;
const samples=[],start=performance.now();
function sample(){
 const began=performance.now();
 const entries=execFileSync("ps",["-eo","pid=,ppid="],{encoding:"utf8"}).trim().split("\n").map(s=>s.trim().split(/\s+/).map(Number));
 const ids=new Set([chrome.pid]);let changed=true;
 while(changed){changed=false;for(const [pid,ppid] of entries)if(ids.has(ppid)&&!ids.has(pid)){ids.add(pid);changed=true;}}
 let pssKiB=0,rssKiB=0;const missing=[],processes=[];
 for(const pid of ids){try{
  const data=readFileSync("/proc/"+pid+"/smaps_rollup","utf8");
  const pss=Number(data.match(/^Pss:\s+(\d+) kB/m)?.[1]),rss=Number(data.match(/^Rss:\s+(\d+) kB/m)?.[1]);
  if(!Number.isFinite(pss)||!Number.isFinite(rss))throw Error("missing metric");
  pssKiB+=pss;rssKiB+=rss;processes.push({pid,pssKiB:pss,rssKiB:rss});
 }catch(e){missing.push(pid);}}
 samples.push({phase,elapsedMs:began-start,sampleDurationMs:performance.now()-began,pssKiB,rssKiB,complete:missing.length===0,missing,processes});
}
const stats=values=>{if(!values.length)return null;const v=values.slice().sort((a,b)=>a-b),q=p=>{const i=(v.length-1)*p,l=Math.floor(i);return v[l]+(v[Math.ceil(i)]-v[l])*(i-l);};return {count:v.length,median:q(.5),iqr:q(.75)-q(.25),min:v[0],max:v.at(-1)};};
const report={schemaVersion:1,engine:name,repeat,revision:process.env.GITHUB_SHA??null,environment:{platform:process.platform,kernel:release(),cpu:cpus()[0].model,logicalCPUs:cpus().length,totalMemBytes:totalmem()},width:3072,height:4080,seed:42,parameters:{radius:15,k:.2,R:128,budgetBytes:67108864},sampleIntervalMs:100,complete:false,samples,note:"Linux headless Chrome full descendant-process aggregate sampled PSS/RSS. PSS apportions shared pages; RSS double counts shared pages. Idle includes only chosen pipeline imports and grayscale input. No forced GC. Decode verification occurs after memory sampling; one final Blob is held during cooldown. Samples are sequential snapshots, not instantaneous peaks. Incomplete samples excluded. Timing may be perturbed by sampler."};
try{
 report.browser=await cdp("Browser.getVersion");
 const {targetId}=await cdp("Target.createTarget",{url:"about:blank"});
 ({sessionId}=await cdp("Target.attachToTarget",{targetId,flatten:true}));
 const evaluate=async expression=>{const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},sessionId);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 await cdp("Page.navigate",{url:root+"build5-memory.html"},sessionId);
 let ready=false;for(let i=0;i<100;i++){if(await evaluate('document.readyState==="complete" && location.origin==="http://127.0.0.1:8080"')){ready=true;break;}await delay(100);}assert.ok(ready,"Benchmark page not ready");
 const workerSource=`
 import {makeFixture} from "${root}fixtures.js";
 import {createRuntime} from "http://127.0.0.1:8080/src/core/runtime.js";
 ${name==="4a"?`
 import {sauvolaRolling} from "http://127.0.0.1:8080/src/image/sauvola.js";
 import {encodeGrayscalePng,planPngExport} from "http://127.0.0.1:8080/src/image/png.js";
 async function process(input,w,h,ctx,opts){
  const output=await sauvolaRolling(input,w,h,{...ctx,reportProgress:v=>ctx.reportProgress(v*.5)},opts);
  const hold=ctx.reserve(output.byteLength);let block;
  try{block=ctx.reserve(planPngExport(w,h).maxRawBlockBytes);return await encodeGrayscalePng(output,w,h,{signal:ctx.signal,onProgress:v=>ctx.reportProgress(.5+.5*v)});}
  finally{block?.();hold();}
 }`:`
 import {sauvolaPngBlocks} from "${root}build5-block-sauvola.js";
 import {encodeGrayscaleBlocksPng} from "${root}build5-block-png.js";
 async function process(input,w,h,ctx,opts){return encodeGrayscaleBlocksPng(sauvolaPngBlocks(input,w,h,ctx,opts),w,h,{signal:ctx.signal,onProgress:ctx.reportProgress});}
 `}
 const width=3072,height=4080,opts={radius:15,k:.2,R:128,budgetBytes:67108864};
 const {pixels}=makeFixture({kind:"shadowed",width,height,seed:42});
 const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 let lastBlob=null;
 async function verify(){
  const bytes=new Uint8Array(await lastBlob.arrayBuffer()),dv=new DataView(bytes.buffer),parts=[];
  if(bytes.length<33||bytes[0]!==137||dv.getUint32(16)!==width||dv.getUint32(20)!==height||bytes[24]!==8||bytes[25]!==0)throw Error("Unexpected PNG");
  let ended=false;
  for(let i=8;i+12<=bytes.length;){const n=dv.getUint32(i),type=String.fromCharCode(...bytes.subarray(i+4,i+8));if(i+12+n>bytes.length)throw Error("Truncated PNG");if(type==="IDAT")parts.push(bytes.subarray(i+8,i+8+n));i+=n+12;if(type==="IEND"){ended=true;break;}}
  if(!ended)throw Error("Missing IEND");
  const raw=new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  if(raw.length!==(width+1)*height)throw Error("Wrong raw length");
  for(let y=0;y<height;y++)if(raw[y*(width+1)]!==0)throw Error("Wrong PNG filter");
  return {rawSha256:await sha(raw),pngSha256:await sha(bytes),pngBytes:bytes.length};
 }
 self.onmessage=async({data:n})=>{try{
  if(n==="verify"){self.postMessage({verification:await verify()});return;}
  const rows=[];
  for(let i=0;i<n;i++){
   lastBlob=null;
   const runtime=createRuntime({budgetBytes:opts.budgetBytes}),start=performance.now();
   const r=await runtime.run(ctx=>process(pixels,width,height,ctx,opts));
   const ms=performance.now()-start;
   if(r.peakTrackedBytes!==${expectedTracked}||r.output.blob.size<33)throw Error("Output size or allocation mismatch");
   lastBlob=r.output.blob;
   rows.push({ms,trackedBytes:r.peakTrackedBytes,pngBytes:lastBlob.size});
  }
  self.postMessage({rows});
 }catch(e){self.postMessage({error:String(e?.message??e)});}};
 self.postMessage({ready:true,inputSha256:await sha(pixels)});
 `;
 report.fixture=await evaluate("new Promise((resolve,reject)=>{const u=URL.createObjectURL(new Blob(["+JSON.stringify(workerSource)+"],{type:'text/javascript'}));window.memWorker=new Worker(u,{type:'module'});window.memWorker.onmessage=e=>resolve(e.data);window.memWorker.onerror=e=>reject(Error(e.message));})");
 assert.equal(report.fixture.inputSha256,"911b1e9d67a0541ea87eac499eda5c81c715484c6edaf608ccb212eb66556b77");
 const run=async n=>{const res=await evaluate("new Promise((resolve,reject)=>{memWorker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);memWorker.onerror=e=>reject(Error(e.message));memWorker.postMessage("+n+");})");assert.equal(res.rows.length,n);return res.rows;};
 phase="idle";sample();sampler=setInterval(sample,100);await delay(3000);
 phase="cold";report.cold=(await run(1))[0];
 phase="warmup";report.warmups=await run(7);
 phase="measured";report.measured=await run(24);
 phase="cooldown";await delay(3000);clearInterval(sampler);sampler=null;
 report.summary={timing:stats(report.measured.map(r=>r.ms)),phases:Object.fromEntries(["idle","cold","warmup","measured","cooldown"].map(p=>{const all=samples.filter(s=>s.phase===p),ok=all.filter(s=>s.complete);return [p,{total:all.length,complete:ok.length,pssKiB:stats(ok.map(s=>s.pssKiB)),rssKiB:stats(ok.map(s=>s.rssKiB))}];}))};
 assert.ok(report.summary.phases.idle.complete>=5,"Insufficient idle PSS coverage");
 assert.ok(report.summary.phases.measured.complete>=5,"Insufficient workload PSS coverage");
 const workload=samples.filter(s=>s.complete&&["cold","warmup","measured"].includes(s.phase));
 report.summary.workloadPssKiB=stats(workload.map(s=>s.pssKiB));
 report.summary.workloadRssKiB=stats(workload.map(s=>s.rssKiB));
 report.summary.sampleDurationMs=stats(samples.map(s=>s.sampleDurationMs));
 report.summary.workloadPssMaxIncreaseKiB=report.summary.workloadPssKiB.max-report.summary.phases.idle.pssKiB.median;
 phase="verify";
 report.verification=await evaluate(`new Promise((resolve,reject)=>{memWorker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.verification);memWorker.onerror=e=>reject(Error(e.message));memWorker.postMessage("verify");})`);
 assert.equal(report.verification.pngBytes,report.measured.at(-1).pngBytes);
 report.summary.pssMedianIncreaseKiB=report.summary.phases.measured.pssKiB.median-report.summary.phases.idle.pssKiB.median;
 report.summary.pssSampledMaxIncreaseKiB=report.summary.phases.measured.pssKiB.max-report.summary.phases.idle.pssKiB.median;
 report.complete=true;
 console.log("B5_MEMORY "+JSON.stringify({engine:name,repeat,coldMs:report.cold.ms,verification:report.verification,summary:report.summary}));
} catch(e){report.error=String(e);throw e;} finally{
 if(sampler!==null)clearInterval(sampler);
 mkdirSync("build5-memory-results",{recursive:true});
 writeFileSync("build5-memory-results/"+name+"-"+repeat+".json",JSON.stringify(report,null,2)+"\n");
 try{await cdp("Browser.close");}catch(e){console.warn("Chrome close:",e.message);}
 if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill();await new Promise(resolve=>chrome.once("exit",resolve));}
 await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(e=>console.warn(e.message));
}
