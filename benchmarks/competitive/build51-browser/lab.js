const $=id=>document.getElementById(id);
let worker=null,report=null;
const controls=["mode","size","kind","warmups","runs","offset","run"];
function busy(v){for(const id of controls)$(id).disabled=v;$("cancel").disabled=!v;$("save").disabled=v||!report;}
function stop(){worker?.terminate();worker=null;busy(false);}
function show(r){
 const table=document.createElement("table"),rows=[["Engine","Median ms","IQR ms","Tracked KiB","PNG KiB","4A / candidate","5 / candidate","Yields","Wait ms"]];
 for(const [n,s] of Object.entries(r.summary.engines))rows.push([n,s.ms.median.toFixed(2),s.ms.iqr.toFixed(2),(s.trackedBytes.max/1024).toFixed(1),(s.pngBytes.median/1024).toFixed(1),s.pairedBaseOverCandidate.median.toFixed(3)+"×",s.paired5OverCandidate.median.toFixed(3)+"×",s.yields?.median??"—",s.yieldWaitMs?.median.toFixed(2)??"—"]);
 for(const [i,row] of rows.entries()){const tr=document.createElement("tr");for(const v of row){const c=document.createElement(i?"td":"th");if(!i)c.scope="col";c.textContent=v;tr.append(c);}table.append(tr);}
 const p=document.createElement("p");p.textContent="Exact pixel mismatches: "+r.summary.mismatchedPixels+" / "+r.summary.comparedPixels.toLocaleString();
 $("summary").replaceChildren(table,p);$("raw").textContent=JSON.stringify(r,null,2);
}
$("run").onclick=()=>{
 if(worker)return;report=null;$("raw").textContent="";$("summary").textContent="Running…";$("progress").value=0;
 if(!isSecureContext||!crypto.subtle){$("status").textContent="HTTPS or localhost required";busy(false);return;}
 const [width,height]=$("size").value.split("x").map(Number);busy(true);
 try{const current=new Worker(new URL("./worker.js",import.meta.url),{type:"module"});worker=current;
 const fail=m=>{if(worker!==current)return;$("status").textContent=m;$("summary").textContent="No complete report.";stop();};
 current.onerror=e=>fail("Worker error: "+e.message);current.onmessageerror=()=>fail("Worker message error");
 current.onmessage=({data:d})=>{if(worker!==current)return;if(d.type==="progress"){$("progress").value=d.event.completed/d.event.total;$("status").textContent=d.event.phase+" · "+d.event.engine;}else if(d.type==="error")fail(d.message);else if(d.type==="done"){report=d.report;show(report);$("progress").value=1;$("status").textContent="Completed: exact parity";stop();}};
 current.postMessage({mode:$("mode").value,width,height,kind:$("kind").value,warmups:+$("warmups").value,runs:+$("runs").value,offset:+$("offset").value});
 }catch(e){$("status").textContent=String(e);stop();}
};
$("cancel").onclick=()=>{stop();$("status").textContent="Cancelled";$("summary").textContent="No complete report.";};
$("save").onclick=()=>{if(!report)return;const u=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="cupe-build51-"+report.mode+"-"+report.fixture.kind+"-"+report.fixture.width+"x"+report.fixture.height+"-"+Date.now()+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);};busy(false);