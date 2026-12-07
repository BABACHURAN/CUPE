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
  await cdp("Page.navigate",{url:"http://127.0.0.1:8080/benchmarks/competitive/build3d-browser/"},sessionId);
  let ready=false;
  for(let i=0;i<100;i++){ready=await evaluate('Boolean(document.getElementById("run"))&&document.readyState==="complete"');if(ready)break;await delay(100);}
  assert.ok(ready,"Lab page failed to load");
  await evaluate('document.getElementById("runs").value="4";document.getElementById("warmups").value="4";document.getElementById("run").click();document.getElementById("cancel").click()');
  assert.match(await evaluate('document.getElementById("status").textContent'),/Cancelled/);
  for(const mode of ["cooperative","no-yield","instrumented"]){
   await evaluate('document.getElementById("schedule").value='+JSON.stringify(mode)+';document.getElementById("run").click()');
   for(let i=0;i<600;i++){if(await evaluate('!document.getElementById("run").disabled'))break;await delay(100);}
   assert.equal(await evaluate('document.getElementById("status").textContent'),"Completed: exact parity");
   const r=JSON.parse(await evaluate('document.getElementById("raw").textContent'));
   assert.equal(r.complete,true);assert.equal(r.mode,mode);assert.equal(r.summary.measuredComplete,4);
   assert.equal(r.summary.comparedPixels,12000000);assert.equal(r.summary.mismatchedPixels,0);
   assert.equal(r.environment.secureContext,true);assert.equal(r.revision,"CBS-build3d-1");
   assert.equal(await evaluate('document.getElementById("save").disabled'),false);
   console.log("BUILD3D_SMOKE "+JSON.stringify({mode,summary:r.summary,environment:r.environment,cancelRetry:true}));
  }
}finally{
  try{await cdp("Browser.close");}catch(e){console.warn("Chrome close:",e.message);}
  if(chrome.exitCode===null&&chrome.signalCode===null){
    chrome.kill();
    await new Promise(resolve=>chrome.once("exit",resolve));
  }
  await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(e=>console.warn("Temporary CI profile cleanup:",e.message));
}
