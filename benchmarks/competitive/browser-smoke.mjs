// Node 24 built-in WebSocket, Chrome DevTools Protocol. No npm dependencies.
import {spawn} from "node:child_process";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const dir=await mkdtemp(join(tmpdir(),"cbs-chrome-"));
const chrome=spawn(process.env.CHROME_BIN??"google-chrome",["--headless","--no-sandbox","--disable-dev-shm-usage","--remote-debugging-port=9222","--user-data-dir="+dir,"about:blank"],{stdio:"ignore"});
let ws;
try{
  let tab;
  for(let i=0;i<100&&!tab;i++){
    try{tab=(await (await fetch("http://127.0.0.1:9222/json/list")).json()).find(t=>t.type==="page");}catch{}
    if(!tab)await delay(100);
  }
  assert.ok(tab,"Chrome DevTools endpoint unavailable");
  ws=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});});
  let seq=0;
  const pending=new Map();
  ws.addEventListener("message",({data})=>{const r=JSON.parse(data),p=pending.get(r.id);if(p){pending.delete(r.id);clearTimeout(p.timer);if(r.error)p.reject(Error(r.error.message));else p.resolve(r.result);}});
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},10000);
    pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
  });
  const evaluate=async expression=>{
    const r=await cdp("Runtime.evaluate",{expression,returnByValue:true});
    if(r.exceptionDetails)throw Error("Browser evaluation failed: "+expression);
    return r.result.value;
  };
  await cdp("Page.navigate",{url:"http://127.0.0.1:8080/benchmarks/competitive/browser/"});
  for(let i=0;i<100;i++){if(await evaluate('Boolean(document.getElementById("run"))&&document.readyState==="complete"'))break;await delay(100);}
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
  assert.equal(report.summary.comparedPixels,1000000);
  assert.equal(report.summary.mismatchedPixels,0);
  assert.equal(report.environment.secureContext,true);
  assert.equal(await evaluate('document.getElementById("save").disabled'),false);
  console.log("BROWSER_SMOKE "+JSON.stringify({summary:report.summary,environment:report.environment,wasmSha256:report.wasmSha256,glueSha256:report.glueSha256,cancelRetry:true}));
}finally{
  ws?.close();
  chrome.kill();
  await new Promise(resolve=>{if(chrome.exitCode!==null)resolve();else chrome.once("exit",resolve);});
  await rm(dir,{recursive:true,force:true});
}
