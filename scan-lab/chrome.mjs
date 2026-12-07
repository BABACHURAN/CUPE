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
const root="http://127.0.0.1:8080/scan-lab/";
const report={complete:false,revision:process.env.GITHUB_SHA??null,results:[]};
try{
 const {targetId}=await cdp("Target.createTarget",{url:"about:blank"});({sessionId}=await cdp("Target.attachToTarget",{targetId,flatten:true}));
 const evaluate=async expression=>{const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},sessionId);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const wait=async expression=>{for(let i=0;i<1200;i++){if(await evaluate(expression))return;await delay(100);}throw Error("Timed out "+expression);};
 await cdp("Page.navigate",{url:root},sessionId);
 await wait('document.readyState==="complete" && !!document.getElementById("sample")?.onclick');
 const click=id=>evaluate("document.getElementById("+JSON.stringify(id)+").click()");
 await click("sample");await wait('!document.getElementById("run").disabled');
 await click("run");await click("cancel");await wait('!document.getElementById("run").disabled');assert.match(await evaluate('document.getElementById("status").textContent'),/Cancelled/);
 for(const mode of ["compare","P32","Y16"]){
 await evaluate("document.getElementById('mode').value="+JSON.stringify(mode)+";document.getElementById('mode').dispatchEvent(new Event('change'))");
 await click("run");await wait('!document.getElementById("run").disabled');
 const status=await evaluate('document.getElementById("status").textContent');assert.match(status,/Completed:/);
 const r=JSON.parse(await evaluate('document.getElementById("raw").textContent'));assert.equal(r.complete,true);assert.equal(r.mode,mode);assert.equal(r.width,1080);assert.equal(r.height,1600);if(mode==="compare")assert.equal(r.summary.mismatchedPixels,0);
 await wait('document.getElementById("after").complete && document.getElementById("after").naturalWidth===1080');
 assert.equal(await evaluate('document.getElementById("save").disabled||document.getElementById("export").disabled'),false);
 report.results.push(r);console.log("ALPHA4_SCAN "+JSON.stringify({mode,summary:r.summary,decodeAndGrayscaleMs:r.decodeAndGrayscaleMs}));
 }
 report.complete=true;
}finally{
 await mkdir("alpha4-scan-results",{recursive:true});await writeFile("alpha4-scan-results/chrome.json",JSON.stringify(report,null,2)+"\n");
 try{await cdp("Browser.close");}catch(e){console.warn(e.message);}
 if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill();await new Promise(resolve=>chrome.once("exit",resolve));}await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(e=>console.warn(e.message));
}
