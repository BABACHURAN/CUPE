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
assert.ok(["alpha3","build21","build3"].includes(name));
assert.ok([1,2].includes(repeat));
const {readFileSync,writeFileSync,mkdirSync}=await import("node:fs");
const {execFileSync}=await import("node:child_process");
const {cpus,totalmem,release}=await import("node:os");
const root="http://127.0.0.1:8080/benchmarks/competitive/";
const file={alpha3:"alpha3-frozen-sauvola.js",build21:"build21-frozen-sauvola.js",build3:"build3-frozen-sauvola.js"}[name];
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
const report={schemaVersion:1,engine:name,repeat,revision:process.env.GITHUB_SHA??null,environment:{platform:process.platform,kernel:release(),cpu:cpus()[0].model,logicalCPUs:cpus().length,totalMemBytes:totalmem()},width:3072,height:4080,seed:42,parameters:{radius:15,k:.2,R:128,budgetBytes:67108864},sampleIntervalMs:100,complete:false,samples,note:"Linux headless Chrome descendant-process aggregate, sampled PSS/RSS; not Android or engine-exclusive RAM. RSS double-counts shared pages. Idle includes imported module and fixture/mask. First operation excludes module loading and fixture generation. Sampling and quality validation can affect browser-wide measurements. No forced GC. Incomplete samples excluded from summaries."};
try{
 report.browser=await cdp("Browser.getVersion");
 const {targetId}=await cdp("Target.createTarget",{url:"about:blank"});
 ({sessionId}=await cdp("Target.attachToTarget",{targetId,flatten:true}));
 const evaluate=async expression=>{const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},sessionId);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 await cdp("Page.navigate",{url:root+"build3d-browser/"},sessionId);
 for(let i=0;i<100;i++){if(await evaluate('document.readyState==="complete" && location.origin==="http://127.0.0.1:8080"'))break;await delay(100);}
 const workerSource=`
 import {makeFixture} from "${root}fixtures.js";
 import {scoreInk,sha256} from "${root}runner.js";
 import {createRuntime} from "http://127.0.0.1:8080/src/core/runtime.js";
 import {sauvolaRolling} from "${root}${file}";
 const width=3072,height=4080,opts={radius:15,k:.2,R:128,budgetBytes:67108864};
 const {pixels,mask}=makeFixture({kind:"shadowed",width,height,seed:42,withMask:true});
 self.onmessage=async({data:n})=>{try{const rows=[];for(let i=0;i<n;i++){const runtime=createRuntime({budgetBytes:opts.budgetBytes});const start=performance.now();const r=await runtime.run(ctx=>sauvolaRolling(pixels,width,height,ctx,opts));const ms=performance.now()-start;const ink=scoreInk(r.output,mask);if(ink.fp||ink.fn||r.peakTrackedBytes!==12582912)throw Error("Output or allocation mismatch");rows.push({ms,trackedBytes:r.peakTrackedBytes,ink});}self.postMessage({rows});}catch(e){self.postMessage({error:String(e)});}};
 self.postMessage({ready:true,inputSha256:await sha256(pixels),maskSha256:await sha256(mask)});
 `;
 report.fixture=await evaluate("new Promise((resolve,reject)=>{const u=URL.createObjectURL(new Blob(["+JSON.stringify(workerSource)+"],{type:'text/javascript'}));window.memWorker=new Worker(u,{type:'module'});window.memWorker.onmessage=e=>resolve(e.data);window.memWorker.onerror=e=>reject(Error(e.message));})");
 assert.equal(report.fixture.inputSha256,"911b1e9d67a0541ea87eac499eda5c81c715484c6edaf608ccb212eb66556b77");
 assert.equal(report.fixture.maskSha256,"fef2bdae80c487b9d96a3028952efad50d9a2cdeb52f6249fd96053273e84a50");
 const run=async n=>{const res=await evaluate("new Promise((resolve,reject)=>{memWorker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);memWorker.onerror=e=>reject(Error(e.message));memWorker.postMessage("+n+");})");assert.equal(res.rows.length,n);return res.rows;};
 phase="idle";sample();sampler=setInterval(sample,100);await delay(3000);
 phase="cold";report.cold=(await run(1))[0];
 phase="warmup";report.warmups=await run(7);
 phase="measured";report.measured=await run(16);
 phase="cooldown";await delay(3000);clearInterval(sampler);sampler=null;
 report.summary={timing:stats(report.measured.map(r=>r.ms)),phases:Object.fromEntries(["idle","cold","warmup","measured","cooldown"].map(p=>{const all=samples.filter(s=>s.phase===p),ok=all.filter(s=>s.complete);return [p,{total:all.length,complete:ok.length,pssKiB:stats(ok.map(s=>s.pssKiB)),rssKiB:stats(ok.map(s=>s.rssKiB))}];}))};
 assert.ok(report.summary.phases.idle.complete>=5,"Insufficient idle PSS coverage");
 assert.ok(report.summary.phases.measured.complete>=3,"Insufficient workload PSS coverage");
 report.summary.pssMedianIncreaseKiB=report.summary.phases.measured.pssKiB.median-report.summary.phases.idle.pssKiB.median;
 report.summary.pssSampledMaxIncreaseKiB=report.summary.phases.measured.pssKiB.max-report.summary.phases.idle.pssKiB.median;
 report.complete=true;
 console.log("CLOUD_MEMORY "+JSON.stringify({engine:name,repeat,coldMs:report.cold.ms,summary:report.summary}));
} catch(e){report.error=String(e);throw e;} finally{
 if(sampler!==null)clearInterval(sampler);
 mkdirSync("cloud-memory-results",{recursive:true});
 writeFileSync("cloud-memory-results/"+name+"-"+repeat+".json",JSON.stringify(report,null,2)+"\n");
 try{await cdp("Browser.close");}catch(e){console.warn("Chrome close:",e.message);}
 if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill();await new Promise(resolve=>chrome.once("exit",resolve));}
 await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(e=>console.warn(e.message));
}
