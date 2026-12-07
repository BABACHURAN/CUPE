const $=id=>document.getElementById(id);
let worker=null,report=null;
const controls=["size","offset","schedule","warmups","runs","run"];
function busy(v){for(const id of controls)$(id).disabled=v;$("cancel").disabled=!v;$("save").disabled=v||!report;}
function stop(){worker?.terminate();worker=null;busy(false);}
const labels={alpha3:"Alpha.3",build21:"Build 2.1",build21aa:"Build 2.1 A/A copy",build3:"Build 3"};
function show(r){
 const table=document.createElement("table"),rows=[["Engine","Median ms","IQR ms","Median timer wait ms"]];
 for(const [n,s] of Object.entries(r.summary.engines))rows.push([labels[n],s.ms?.median.toFixed(2)??"N/A",s.ms?.iqr.toFixed(2)??"N/A",s.yieldWaitMs?.median.toFixed(2)??"N/A"]);
 rows.forEach((row,i)=>{const tr=document.createElement("tr");for(const v of row){const c=document.createElement(i?"td":"th");c.textContent=v;if(!i)c.scope="col";tr.append(c);}table.append(tr);});
 const p=document.createElement("p");p.textContent="Measured rounds: "+r.summary.measuredComplete+"/"+r.runs+" · Pixel mismatches: "+r.summary.mismatchedPixels+" / "+r.summary.comparedPixels.toLocaleString();
 const aa=document.createElement("p");aa.textContent="A/A paired ratio (Build 2.1 / identical copy): "+(r.summary.pairedRatios.aa?.median.toFixed(4)??"N/A")+" · IQR "+(r.summary.pairedRatios.aa?.iqr.toFixed(4)??"N/A");
 $("summary").replaceChildren(table,p,aa);$("raw").textContent=JSON.stringify(r,null,2);
}
$("run").addEventListener("click",()=>{
 if(worker)return;report=null;$("raw").textContent="";$("summary").textContent="Running…";$("progress").value=0;
 if(!isSecureContext||!globalThis.crypto?.subtle){$("status").textContent="Use localhost or HTTPS.";busy(false);return;}
 const [width,height]=$("size").value.split("x").map(Number);
 busy(true);$("status").textContent="Starting fresh worker";
 try{
  const current=new Worker(new URL("./worker.js",import.meta.url),{type:"module"});worker=current;
  const fail=message=>{if(worker!==current)return;$("status").textContent=message;$("summary").textContent="No complete report.";stop();};
  current.onerror=e=>fail("Worker error: "+(e.message||"unknown"));current.onmessageerror=()=>fail("Worker message error");
  current.onmessage=({data:d})=>{
   if(worker!==current)return;
   if(d.type==="progress"){$("progress").value=d.event.completed/d.event.total;$("status").textContent=d.event.phase+" "+(d.event.index+1)+" — "+labels[d.event.engine];}
   if(d.type==="error")fail(d.message);
   if(d.type==="done"){report=d.report;show(report);$("progress").value=report.complete?1:$("progress").value;$("status").textContent=report.complete?"Completed: exact parity":"Incomplete: "+(report.error??"unknown error");stop();}
  };
  current.postMessage({width,height,mode:$("schedule").value,offset:Number($("offset").value),warmups:Number($("warmups").value),runs:Number($("runs").value)});
 }catch(e){$("status").textContent=String(e.message??e);stop();}
});
$("cancel").addEventListener("click",()=>{stop();$("status").textContent="Cancelled — worker terminated.";$("summary").textContent="No complete report.";});
$("save").addEventListener("click",()=>{
 if(!report)return;const u=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=u;a.download="cupe-build3d-"+report.mode+"-"+report.fixture.width+"x"+report.fixture.height+"-offset"+report.offset+"-"+Date.now()+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
});busy(false);
