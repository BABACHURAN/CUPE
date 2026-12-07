const $=id=>document.getElementById(id);
let worker=null,report=null;
const controls=["size","baseline","schedule","runs","run"];
function busy(value){
  for(const id of controls)$(id).disabled=value;
  $("cancel").disabled=!value;$("save").disabled=value||!report;
}
function stop(){worker?.terminate();worker=null;busy(false);}
function show(r){
  const table=document.createElement("table");
  const rows=[["Engine","Median (ms)","IQR (ms)","Successful runs"]];
  for(const [name,s] of Object.entries(r.summary.engines))rows.push([name==="cupe"?"Build 2.1 guarded":name,s.medianMs?.toFixed(2)??"N/A",s.iqrMs?.toFixed(2)??"N/A",s.completed+"/"+r.runs]);
  rows.forEach((row,i)=>{
    const tr=document.createElement("tr");
    for(const v of row){const cell=document.createElement(i?"td":"th");cell.textContent=v;if(!i)cell.scope="col";tr.append(cell);}
    table.append(tr);
  });
  const parity=document.createElement("p");
  parity.textContent="Pixel mismatches: "+(r.summary.mismatchedPixels??"not compared")+" / "+r.summary.comparedPixels.toLocaleString()+" measured comparisons. "+(r.complete?(r.exactExpected?"All rounds passed.":"Different algorithm; inspect ink scores."):"Incomplete or exact parity failed; inspect report.");
  const quality=document.createElement("p");
  quality.textContent=Object.keys(r.summary.engines).map(name=>{const sample=r.rounds.find(x=>x.phase==="measured"&&x.samples[name]?.ink)?.samples[name]?.ink;return name+" synthetic ink F1: "+(sample?.f1?.toFixed(4)??"N/A");}).join(" | ");
  $("summary").replaceChildren(table,parity,quality);
  $("raw").textContent=JSON.stringify(r,null,2);
}
$("run").addEventListener("click",()=>{
  if(worker)return;
  report=null;$("raw").textContent="";$("summary").textContent="Running…";$("progress").value=0;
  if(!isSecureContext||!globalThis.crypto?.subtle){$("status").textContent="Secure context required. Open localhost through USB ADB reverse or HTTPS.";busy(false);return;}
  const [width,height]=$("size").value.split("x").map(Number);
  const runs=Number($("runs").value),warmups=2;
  busy(true);$("status").textContent="Starting worker";
  try{
    const current=new Worker(new URL("./worker.js",import.meta.url),{type:"module"});
    worker=current;
    const fail=message=>{if(worker!==current)return;$("status").textContent=message;$("summary").textContent="No complete report.";stop();};
    current.onerror=e=>fail("Worker error: "+(e.message||"unknown"));
    current.onmessageerror=()=>fail("Worker message could not be decoded");
    current.onmessage=({data:d})=>{
      if(worker!==current)return;
      if(d.type==="stage")$("status").textContent=d.text;
      if(d.type==="progress"){
        const e=d.event,round=e.phase==="warmup"?e.index:warmups+e.index;
        $("progress").value=round/(warmups+runs);
        $("status").textContent=e.phase+" "+(e.index+1)+" — "+e.engine.toUpperCase();
      }
      if(d.type==="error")fail(d.message);
      if(d.type==="done"){
        report=d.report;show(report);$("progress").value=1;
        $("status").textContent=report.complete?(report.exactExpected?"Completed: exact parity":"Completed: Toolbox comparison"):"Completed with failures or mismatches";
        stop();
      }
    };
    current.postMessage({fixture:{kind:"shadowed",width,height,seed:42,withMask:true},runs,warmups,
      baseline:$("baseline").value,cooperative:$("schedule").value==="cooperative",revision:"CBS-build21-browser-2-toolbox"});
  }catch(e){$("status").textContent=String(e.message??e);stop();}
});
$("cancel").addEventListener("click",()=>{
  stop();$("status").textContent="Cancelled — worker terminated; unfinished results discarded.";
  $("summary").textContent="No complete report.";
});
$("save").addEventListener("click",()=>{
  if(!report)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="cupe-build21-"+report.baseline+"-"+report.fixture.width+"x"+report.fixture.height+"-"+Date.now()+".json";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
busy(false);
