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
const report={revision:process.env.GITHUB_SHA??null,complete:false,results:[]};
try{
 report.browser=await cdp("Browser.getVersion");
 const {targetId}=await cdp("Target.createTarget",{url:"about:blank"});
 ({sessionId}=await cdp("Target.attachToTarget",{targetId,flatten:true}));
 const evaluate=async expression=>{const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},sessionId);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 await cdp("Page.navigate",{url:root+"build51-browser/"},sessionId);
 let ready=false;for(let i=0;i<100;i++){if(await evaluate('document.readyState==="complete"&&!!document.getElementById("run")')){ready=true;break;}await delay(100);}assert.ok(ready);
 await evaluate('document.getElementById("run").click();document.getElementById("cancel").click()');
 assert.match(await evaluate('document.getElementById("status").textContent'),/Cancelled/);
 const set=(id,value)=>evaluate("document.getElementById("+JSON.stringify(id)+").value="+JSON.stringify(String(value)));
 for(const [mode,size,kind,offset,warmups,runs] of [
 ["performance","1000x1000","shadowed",0,6,12],
 ["performance","1500x2000","shadowed",1,6,12],
 ["performance","3072x4080","shadowed",0,6,12],
 ["performance","3072x4080","shadowed",3,6,12],
 ["performance","1500x2000","noise",2,6,12],
 ["performance","1500x2000","uniform",4,6,12],
 ["diagnostic","3072x4080","shadowed",1,6,12]
 ]){
  for(const [id,v] of Object.entries({mode,size,kind,offset,warmups,runs}))await set(id,v);
  await evaluate('document.getElementById("run").click()');
  let done=false;for(let i=0;i<2400;i++){if(await evaluate('!document.getElementById("run").disabled')){done=true;break;}await delay(100);}
  assert.ok(done,"Lab timed out");
  assert.equal(await evaluate('document.getElementById("status").textContent'),"Completed: exact parity");
  const r=JSON.parse(await evaluate('document.getElementById("raw").textContent'));assert.equal(r.complete,true);assert.equal(r.summary.mismatchedPixels,0);assert.equal(r.rounds.length,warmups+runs);
  assert.equal(await evaluate('document.getElementById("save").disabled'),false);
  report.results.push(r);console.log("B51_RESULT "+JSON.stringify({mode,size,kind,offset,environment:r.environment,summary:r.summary}));
 }
 // Native browser image decoding independently checks packed grayscale pixels.
 const native=await evaluate(`(async()=>{
  const root="http://127.0.0.1:8080/benchmarks/competitive/";
  const {optimizedPipeline}=await import(root+"build51-runner.js");
  const {makeFixture}=await import(root+"fixtures.js");
  const {createRuntime}=await import("/src/core/runtime.js");
  const {sauvolaRolling}=await import("/src/image/sauvola.js");
  const w=1003,h=129,{pixels}=makeFixture({width:w,height:h,kind:"shadowed",seed:42}),opts={radius:15,k:.2,R:128,budgetBytes:67108864};
  const expected=(await createRuntime().run(ctx=>sauvolaRolling(pixels,w,h,ctx,opts))).output;
  const r=await createRuntime().run(ctx=>optimizedPipeline(pixels,w,h,ctx,{...opts,bitDepth:1}));
  const image=await createImageBitmap(r.output.blob),canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext("2d");
  ctx.drawImage(image,0,0);image.close();const rgba=ctx.getImageData(0,0,w,h).data;
  let mismatch=0;for(let i=0;i<expected.length;i++)if(rgba[i*4]!==expected[i]||rgba[i*4+1]!==expected[i]||rgba[i*4+2]!==expected[i]||rgba[i*4+3]!==255)mismatch++;
  return {pixels:expected.length,mismatch};
 })()`);
 assert.equal(native.mismatch,0);report.nativeDecode=native;console.log("B51_NATIVE "+JSON.stringify(native));
 report.complete=true;
}finally{
 await mkdir("build51-results",{recursive:true});await writeFile("build51-results/chrome.json",JSON.stringify(report,null,2)+"\n");
 try{await cdp("Browser.close");}catch(e){console.warn(e.message);}
 if(chrome.exitCode===null&&chrome.signalCode===null){chrome.kill();await new Promise(resolve=>chrome.once("exit",resolve));}
 await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200}).catch(e=>console.warn(e.message));
}
