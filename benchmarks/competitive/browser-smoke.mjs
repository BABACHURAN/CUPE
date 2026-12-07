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
try{
  console.log("Chrome:",await cdp("Browser.getVersion"));
  const {targetId}=await cdp("Target.createTarget",{url:"about:blank"});
  ({sessionId}=await cdp("Target.attachToTarget",{targetId,flatten:true}));
  const evaluate=async expression=>{
    const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},sessionId);
    if(r.exceptionDetails)throw Error("Browser evaluation failed: "+expression);
    return r.result.value;
  };
  await cdp("Page.navigate",{url:"http://127.0.0.1:8080/benchmarks/competitive/browser/"},sessionId);
  let ready=false;
  for(let i=0;i<100;i++){ready=await evaluate('Boolean(document.getElementById("run"))&&document.readyState==="complete"');if(ready)break;await delay(100);}
  assert.ok(ready,"Lab page failed to load");
  await evaluate('document.getElementById("runs").value="1";document.getElementById("run").click();document.getElementById("cancel").click()');
  assert.match(await evaluate('document.getElementById("status").textContent'),/Cancelled/);
  await evaluate('document.getElementById("run").click()');
  let status;
  for(let i=0;i<300;i++){
    status=await evaluate('document.getElementById("status").textContent');
    if(await evaluate('!document.getElementById("run").disabled'))break;
    await delay(100);
  }
  assert.equal(status,"Completed: exact parity");
  const report=JSON.parse(await evaluate('document.getElementById("raw").textContent'));
  assert.equal(report.baseline,"alpha3");
  assert.equal(report.summary.comparedPixels,1000000);
  assert.equal(report.summary.mismatchedPixels,0);
  assert.equal(report.environment.secureContext,true);
  assert.equal(await evaluate('document.getElementById("save").disabled'),false);
  console.log("BROWSER_SMOKE "+JSON.stringify({summary:report.summary,environment:report.environment,wasmSha256:report.wasmSha256,glueSha256:report.glueSha256,cancelRetry:true}));
  await evaluate('document.getElementById("baseline").value="doxa";document.getElementById("run").click()');
  for(let i=0;i<300;i++){if(await evaluate('!document.getElementById("run").disabled'))break;await delay(100);}
  assert.equal(await evaluate('document.getElementById("status").textContent'),"Completed: exact parity");
  const external=JSON.parse(await evaluate('document.getElementById("raw").textContent'));
  assert.equal(external.baseline,"doxa");assert.equal(external.summary.mismatchedPixels,0);assert.equal(external.summary.comparedPixels,1000000);
  console.log("DOXA_SMOKE "+JSON.stringify(external.summary));
  await evaluate('document.getElementById("baseline").value="toolbox";document.getElementById("run").click()');
  for(let i=0;i<300;i++){if(await evaluate('!document.getElementById("run").disabled'))break;await delay(100);}
  assert.equal(await evaluate('document.getElementById("status").textContent'),"Completed: Toolbox comparison");
  const toolbox=JSON.parse(await evaluate('document.getElementById("raw").textContent'));
  assert.equal(toolbox.baseline,"toolbox");assert.equal(toolbox.exactExpected,false);assert.equal(toolbox.summary.comparedPixels,1000000);
  assert.ok(Number.isFinite(toolbox.rounds.at(-1).samples.toolbox.ink.f1));
  assert.ok(toolbox.rounds.at(-1).samples.toolbox.estimatedArrayBytes>0);
  console.log("TOOLBOX_SMOKE "+JSON.stringify(toolbox.summary));
  for(const engine of ["alpha3","cupe","doxa","toolbox"]){
    const result=await evaluate(`new Promise((resolve,reject)=>{const w=new Worker("./memory-worker.js",{type:"module"});w.onerror=e=>{w.terminate();reject(Error(e.message));};w.onmessage=({data:d})=>{if(d.type==="done"){w.terminate();resolve(d.report);}};w.postMessage({engine:${JSON.stringify(engine)},smoke:true});})`);
    assert.equal(result.complete,true,result.error);
    assert.equal(result.samples.length,2);
    assert.ok(result.phases.workloadStart&&result.phases.cooldownEnd);
    assert.equal(result.inputSha256,"2dd9695d1e71d26f29e00d213384e7ccadbdb7ee83465933724efc37e4ec5e05");
    console.log("MEMORY_SMOKE "+JSON.stringify({engine,complete:result.complete,phases:result.phases}));
  }
}finally{
  try{await cdp("Browser.close");}catch(e){console.warn("Chrome close:",e.message);}
  if(chrome.exitCode===null&&chrome.signalCode===null){
    chrome.kill();
    await new Promise(resolve=>chrome.once("exit",resolve));
  }
  await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(e=>console.warn("Temporary CI profile cleanup:",e.message));
}
