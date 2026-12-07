import {snapshotImage,planDecode} from "../src/image/inspect.js";
import {planOptimizedBlocks} from "../benchmarks/competitive/build51-sauvola.js";
import {planPngExport} from "../src/image/png.js";
const $=id=>document.getElementById(id),MIB=1048576;
let file=null,busy=false,worker=null,preparing=false,cancelled=false,job=0,output=null,report=null,previewUrl=null;
const controls=["file","sample","mode","runs","decodeBudget","radius","k"];
const mib=n=>(n/MIB).toFixed(2)+" MiB";
function lock(v){busy=v;for(const id of controls)$(id).disabled=v;$("run").disabled=v||!file;$("cancel").disabled=!v||(!preparing&&!worker)||cancelled;$("save").disabled=v||!output;$("export").disabled=v||!report;}
function clear(){if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$("after").removeAttribute("src");$("after").hidden=true;output=null;report=null;$("raw").textContent="";$("summary").textContent="";$("progress").value=0;}
function opts(){return {mode:$("mode").value,runs:Number($("runs").value),decodeBudget:Number($("decodeBudget").value)*MIB,radius:Number($("radius").value),k:Number($("k").value),budgetBytes:64*MIB};}
function preflight(w,h,o){
 const decode=planDecode(w,h,o.decodeBudget,file.encodedBytes);
 const packed=planOptimizedBlocks(w,h,o.mode==="Y16"?8:1).trackedBytes;
 const baseline=o.mode==="compare"?w*h+Math.max(16*w,planPngExport(w,h).maxRawBlockBytes):0;
 if(Math.max(packed,baseline)>o.budgetBytes)throw Error("Pipeline exceeds the 64 MiB tracked budget. Choose P32 only or a smaller photo.");
 return {decode,packed,baseline};
}
function plan(){if(!file)return;try{const p=preflight(file.w,file.h,opts());$("plan").textContent="Estimated decode: "+mib(p.decode.estimatedBytes)+" · selected streaming allocation: "+(p.packed/1024).toFixed(1)+" KiB"+(p.baseline?" · baseline "+mib(p.baseline):"");}catch(e){$("plan").textContent=e.message;}}
async function loadFile(f){if(busy)return;clear();file=null;$("before").width=$("before").height=1;lock(true);try{if(!f)return;$("status").textContent="Reading local image…";const m=await snapshotImage(f);file={blob:m.blob,w:m.width,h:m.height,format:m.format,encodedBytes:m.encodedBytes};$("info").textContent=file.w+" × "+file.h+" px · "+mib(file.encodedBytes)+" · "+file.format;$("status").textContent="Image ready. Run the scan test.";plan();}catch(e){$("info").textContent="Image unavailable.";$("status").textContent=e.message;}finally{$("file").value="";lock(false);}}
$("file").onchange=()=>loadFile($("file").files[0]);
for(const id of controls.slice(2))$(id).onchange=()=>{clear();plan();lock(false);};
$("sample").onclick=async()=>{if(busy)return;lock(true);const c=document.createElement("canvas");let blob;try{c.width=1080;c.height=1600;const g=c.getContext("2d"),grad=g.createLinearGradient(0,0,1080,1600);grad.addColorStop(0,"#fff8df");grad.addColorStop(1,"#978f7f");g.fillStyle=grad;g.fillRect(0,0,1080,1600);g.fillStyle="#252525";g.font="bold 44px sans-serif";g.fillText("CUPE scan test",50,90);g.font="30px sans-serif";for(let i=0;i<23;i++)g.fillText("Line "+(i+1)+" — document scan sample",50,180+i*59);blob=await new Promise(r=>c.toBlob(r,"image/png"));if(!blob)throw Error("Sample failed");}catch(e){$("status").textContent=e.message;}finally{c.width=c.height=1;lock(false);}if(blob)await loadFile(blob);};
function finish(message){worker?.terminate();worker=null;preparing=false;$("status").textContent=message;lock(false);}
function show(r){const table=document.createElement("table"),rows=[["Engine","Median ms","PNG KiB","Tracked KiB"],...Object.entries(r.summary.engines).map(([n,s])=>[n,s.ms.median.toFixed(2),(s.pngBytes.median/1024).toFixed(2),(s.trackedBytes.max/1024).toFixed(2)])];for(const [i,row] of rows.entries()){const tr=document.createElement("tr");for(const v of row){const c=document.createElement(i?"td":"th");if(!i)c.scope="col";c.textContent=v;tr.append(c);}table.append(tr);}const p=document.createElement("p");p.textContent="Decode + grayscale: "+r.decodeAndGrayscaleMs.toFixed(1)+" ms · "+(r.summary.comparedPixels===null?"No comparison":r.summary.mismatchedPixels+" / "+r.summary.comparedPixels.toLocaleString()+" mismatched pixels");$("summary").replaceChildren(table,p);$("raw").textContent=JSON.stringify(r,null,2);}
$("run").onclick=async()=>{
 if(busy||!file)return;clear();cancelled=false;preparing=true;lock(true);const current=++job;let bitmap,canvas;
 try{
 const o=opts();if(!isSecureContext||!crypto.subtle||typeof CompressionStream!=="function"||typeof DecompressionStream!=="function")throw Error("Secure context and native compression required.");
 if(!Number.isInteger(o.radius)||o.radius<0||o.radius>100||!Number.isFinite(o.k)||o.k<0||o.k>1)throw Error("Invalid radius or sensitivity.");
 preflight(file.w,file.h,o);preflight(file.h,file.w,o);
 const start=performance.now();$("status").textContent="Decoding original resolution…";
 bitmap=await createImageBitmap(file.blob);if(cancelled)throw Error("Cancelled");
 const w=bitmap.width,h=bitmap.height;if(!((w===file.w&&h===file.h)||(w===file.h&&h===file.w)))throw Error("Decoded dimensions differ from header");
 const decodeOnlyMs=performance.now()-start,p=preflight(w,h,o),gray=new Uint8Array(w*h);
 canvas=document.createElement("canvas");canvas.width=w;canvas.height=Math.min(64,h);const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Canvas unavailable");
 $("status").textContent="Converting to grayscale…";
 for(let y=0;y<h;y+=64){const n=Math.min(64,h-y);ctx.fillStyle="#fff";ctx.fillRect(0,0,w,n);ctx.drawImage(bitmap,0,y,w,n,0,0,w,n);const a=ctx.getImageData(0,0,w,n).data;for(let i=0;i<w*n;i++){const j=4*i;gray[y*w+i]=(77*a[j]+150*a[j+1]+29*a[j+2]+128)>>8;}if((y/64)%8===7){await new Promise(r=>setTimeout(r,0));if(cancelled)throw Error("Cancelled");}}
 canvas.width=canvas.height=1;const decodeAndGrayscaleMs=performance.now()-start;
 const before=$("before"),scale=Math.min(1,900/Math.max(w,h));before.width=Math.max(1,Math.round(w*scale));before.height=Math.max(1,Math.round(h*scale));before.getContext("2d").drawImage(bitmap,0,0,before.width,before.height);bitmap.close();bitmap=null;
 if(cancelled)throw Error("Cancelled");preparing=false;worker=new Worker(new URL("./worker.js",import.meta.url),{type:"module"});lock(true);
 worker.onerror=e=>{if(current===job)finish("Worker failed: "+e.message);};
 worker.onmessage=({data:d})=>{if(current!==job)return;if(d.type==="progress"){$("progress").value=d.value;$("status").textContent=d.stage+" · "+Math.round(d.value*100)+"%";}else if(d.type==="error"){finish(d.message);}else if(d.type==="done"){try{output=d.blob;report={...d.report,decodeOnlyMs,decodeAndGrayscaleMs,decodePolicy:p.decode,encodedDimensions:{width:file.w,height:file.h,format:file.format,encodedBytes:file.encodedBytes}};previewUrl=URL.createObjectURL(output);$("after").src=previewUrl;$("after").hidden=false;show(report);$("progress").value=1;finish("Completed: "+(report.mode==="compare"?"exact parity":"PNG ready"));}catch(e){clear();finish(e.message);}}};
 worker.postMessage({input:gray.buffer,w,h,...o},[gray.buffer]);$("status").textContent="Processing…";
 }catch(e){finish(cancelled?"Cancelled.":e.message);}finally{bitmap?.close();if(canvas)canvas.width=canvas.height=1;}
};
$("cancel").onclick=()=>{if(preparing){cancelled=true;lock(true);$("status").textContent="Cancelling after decode step…";}else if(worker){job++;clear();finish("Cancelled.");}};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
$("save").onclick=()=>{if(output)download(output,"cupe-alpha4-scan-"+Date.now()+".png");};
$("export").onclick=()=>{if(report)download(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}),"cupe-alpha4-scan-"+report.width+"x"+report.height+"-"+Date.now()+".json");};lock(false);
