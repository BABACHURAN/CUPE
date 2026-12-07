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
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},180000);
  pending.set(id,{resolve,reject,timer});
  chrome.stdio[3].write(JSON.stringify({id,method,params,...(session?{sessionId:session}:{})})+"\0");
});

const {mkdir,writeFile}=await import("node:fs/promises");
const root="http://127.0.0.1:8080/benchmarks/competitive/";
const report={revision:process.env.GITHUB_SHA??null,complete:false,balanced:[],isolated:[],note:"Linux Chrome, no memory sampler. Balanced same worker vs isolated fresh worker; isolated sessions share one browser process, not fresh browser profiles. Identical fixture/parameters. Timings exclude setup and verification."};
try{
 report.browser=await cdp("Browser.getVersion");
 const {targetId}=await cdp("Target.createTarget",{url:"about:blank"});
 ({sessionId}=await cdp("Target.attachToTarget",{targetId,flatten:true}));
 const evaluate=async expression=>{const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},sessionId);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 await cdp("Page.navigate",{url:root+"build3d-browser/"},sessionId);
 let ready=false;for(let i=0;i<100;i++){if(await evaluate('document.readyState==="complete"&&location.origin==="http://127.0.0.1:8080"')){ready=true;break;}await delay(100);}assert.ok(ready);
 const runWorker=async(source,opts)=>await evaluate("new Promise((resolve,reject)=>{const u=URL.createObjectURL(new Blob(["+JSON.stringify(source)+"],{type:'text/javascript'}));const w=new Worker(u,{type:'module'});const clean=()=>{w.terminate();URL.revokeObjectURL(u);};w.onmessage=e=>{clean();e.data.error?reject(Error(e.data.error)):resolve(e.data);};w.onerror=e=>{clean();reject(Error(e.message));};w.postMessage("+JSON.stringify(opts)+");})");
 const balancedSource=`import {runDiagnostic} from "${root}build4b-runner.js";self.onmessage=async({data})=>{try{self.postMessage(await runDiagnostic(data));}catch(e){self.postMessage({error:String(e)});}};`;
 for(const [width,height] of [[1000,1000],[1500,2000],[3072,4080]])for(const offset of [0,1]){
  const r=await runWorker(balancedSource,{width,height,offset,warmups:8,runs:16});
  assert.equal(r.complete,true);assert.equal(r.summary.mismatchedPixels,0);assert.equal(r.summary.measuredComplete,16);
  report.balanced.push(r);console.log("B4B_BALANCED "+JSON.stringify({width,height,offset,summary:r.summary}));
 }
 const isolatedSource=`
 import {makeFixture} from "${root}fixtures.js";
 import {sha256,scoreInk} from "${root}runner.js";
 import {createRuntime} from "http://127.0.0.1:8080/src/core/runtime.js";
 import {sauvolaRolling as build4a} from "${root}build4a-frozen-sauvola.js";
 import {sauvolaRolling as build21} from "${root}build21-frozen-sauvola.js";
 import {sauvolaRolling as build3} from "${root}build3-frozen-sauvola.js";
 import {sauvolaRolling as build4b} from "http://127.0.0.1:8080/src/image/sauvola.js";
 import {stats} from "${root}build4b-runner.js";
 const engines={build4a,build21,build3,build4b};
 self.onmessage=async({data:{name,repeat,width,height}})=>{try{
 const {pixels,mask}=makeFixture({kind:"shadowed",width,height,seed:42,withMask:true}),opts={radius:15,k:.2,R:128,budgetBytes:67108864},rows=[];
 const inputSha256=await sha256(pixels),maskSha256=await sha256(mask);
 for(let i=0;i<24;i++){
  const runtime=createRuntime({budgetBytes:opts.budgetBytes}),t=performance.now();
  const result=await runtime.run(ctx=>engines[name](pixels,width,height,ctx,opts));
  const ms=performance.now()-t,ink=scoreInk(result.output,mask);
  if(ink.fp||ink.fn||result.peakTrackedBytes!==width*height+16*width)throw Error("Quality or allocation failure");
  rows.push({ms,trackedBytes:result.peakTrackedBytes,ink});
 }
 self.postMessage({name,repeat,width,height,inputSha256,maskSha256,rows,firstMs:rows[0].ms,warm:stats(rows.slice(8).map(r=>r.ms))});
 }catch(e){self.postMessage({error:String(e)});}};
 `;
 for(const [repeat,order] of [[1,["build4a","build21","build3","build4b"]],[2,["build4b","build3","build21","build4a"]]])for(const name of order){
  const r=await runWorker(isolatedSource,{name,repeat,width:3072,height:4080});report.isolated.push(r);console.log("B4B_ISOLATED "+JSON.stringify({name,repeat,firstMs:r.firstMs,warm:r.warm}));
 }
 report.complete=true;
}finally{
 await mkdir("build4b-results",{recursive:true});
 await writeFile("build4b-results/chrome.json",JSON.stringify(report,null,2)+"\n");
 try{await cdp("Browser.close");}catch(e){console.warn(e.message);}
 if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill();await new Promise(resolve=>chrome.once("exit",resolve));}
 await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(e=>console.warn(e.message));
}
