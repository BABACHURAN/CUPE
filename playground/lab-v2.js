const $=id=>document.getElementById(id);
const MiB=1048576;
const info={logicalProcessors:navigator.hardwareConcurrency??null,deviceMemoryGiB:navigator.deviceMemory??null,userAgent:navigator.userAgent};
$("device").textContent=(info.logicalProcessors??"Unknown")+" logical processors · "+(info.deviceMemoryGiB==null?"RAM estimate unavailable":info.deviceMemoryGiB+" GiB approximate RAM");
let active=null, report=null;
function finish(job,message){if(active!==job)return;for(const w of job.workers)w.terminate();active=null;$("status").textContent=message;$("run").disabled=false;$("cancel").disabled=true;for(const id of ["budget","workers","size"])$(id).disabled=false;}
$("run").onclick=()=>{
 const budget=Number($("budget").value)*MiB,count=Number($("workers").value),total=Number($("size").value)*MiB;
 report=null;$("download").disabled=true;$("progress").value=0;$("elapsed").textContent=$("peak").textContent="—";$("result").textContent="No results.";
 if(total>budget){$("status").textContent="Rejected: input exceeds selected tracked budget. No quality reduction applied.";return;}
 if(count>(navigator.hardwareConcurrency||1)){$("status").textContent="Selected workers exceed browser-reported concurrency.";return;}
 const job={workers:[],progress:Array(count).fill(0),results:Array(count).fill(null),start:performance.now()};active=job;
 $("run").disabled=true;$("cancel").disabled=false;for(const id of ["budget","workers","size"])$(id).disabled=true;$("status").textContent="Processing…";
 try{
 for(let i=0;i<count;i++){
 const w=new Worker(new URL("./smoke-worker.js?v=2",import.meta.url),{type:"module"});job.workers.push(w);
 w.onerror=()=>finish(job,"Worker failed.");
 w.onmessage=({data})=>{
 if(active!==job)return;
 if(data.type==="error"){finish(job,data.message);return;}
 if(data.type==="progress"){job.progress[i]=data.value;$("progress").value=job.progress.reduce((a,b)=>a+b,0)/count;}
 if(data.type==="result"){
 job.results[i]=data;
 if(job.results.every(Boolean)){
 const elapsedMs=performance.now()-job.start,trackedPeakUpperBoundBytes=job.results.reduce((a,b)=>a+b.peakTrackedBytes,0);
 report={kind:"synthetic worker smoke test; not a Toolbox benchmark",device:info,workers:count,budgetBytes:budget,inputBytes:total,elapsedMs,trackedPeakUpperBoundBytes,checksums:job.results.map(x=>x.output)};
 $("elapsed").textContent=elapsedMs.toFixed(1)+" ms";$("peak").textContent=(trackedPeakUpperBoundBytes/MiB).toFixed(1)+" MiB";$("progress").value=1;$("result").textContent=JSON.stringify(report,null,2);$("download").disabled=false;finish(job,"Completed. Tracked peak is a sum of worker peaks (upper bound).");
 }
 }
 };
 w.postMessage({budgetBytes:Math.floor(budget/count),bytes:Math.floor(total/count)});
 }
 }catch(e){finish(job,String(e));}
};
$("cancel").onclick=()=>{if(active)finish(active,"Cancelled; workers terminated.");};
$("download").onclick=()=>{if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="cupe-smoke-report.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
if("serviceWorker" in navigator){navigator.serviceWorker.register("../sw.js",{updateViaCache:"none"}).then(()=>navigator.serviceWorker.ready).then(()=>{$("offline").textContent="Offline cache installed. Reload in airplane mode to verify.";}).catch(()=>{$("offline").textContent="Offline cache unavailable.";});}else $("offline").textContent="Offline cache unsupported.";

$("status").textContent="Ready — build 2.";
$("run").disabled=false;
