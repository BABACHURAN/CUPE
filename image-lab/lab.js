import {planSauvola,planRollingSauvola} from "../src/image/sauvola.js";
import {snapshotImage,planDecode} from "../src/image/inspect.js";
const $=id=>document.getElementById(id),MIB=1048576;
let file=null,worker=null,output=null,report=null,busy=false,job=0,preparing=false,cancelRequested=false;
const controls=["file","sample","engine","budget","decodeBudget","radius","k","reference","runs"];
const mib=n=>(n/MIB).toFixed(2)+" MiB";
function lock(value){busy=value;for(const id of controls)$(id).disabled=value;$("run").disabled=value||!file;$("cancel").disabled=!value||(!worker&&!preparing)||cancelRequested;$("export").disabled=value||!report;$("save").disabled=value||!output;}
function clear(){output=null;report=null;$("summary").textContent="";$("report").textContent="No results.";$("after").width=1;$("after").height=1;$("progress").value=0;}
function settings(){return {engine:$("engine").value,decodeBudget:Number($("decodeBudget").value)*MIB,budget:Number($("budget").value)*MIB,reference:Number($("reference").value)*MIB,radius:Number($("radius").value),k:Number($("k").value),runs:Number($("runs").value)};}
function preflight(w,h,opts){
 const decode=planDecode(w,h,opts.decodeBudget,file.encodedBytes);
 const band=(opts.engine==="banded"||opts.engine==="both")?planSauvola(w,h,opts.radius,opts.budget):null;
 const rolling=opts.engine!=="banded"?planRollingSauvola(w,h,opts.budget):null;
 return {decode,band,rolling};
}
function plan(){if(!file)return;try{const opts=settings(),p=preflight(file.w,file.h,opts);$("plan").textContent="Estimated decode working set "+mib(p.decode.estimatedBytes)+(p.band?" · banded "+p.band.bandRows+" rows / "+mib(p.band.trackedBytes):"")+(p.rolling?" · rolling "+mib(p.rolling.trackedBytes):"")+" · full-frame estimate "+mib(file.w*file.h+16*(file.w+1)*(file.h+1))+". Orientation may change band height.";}catch(e){$("plan").textContent=e.message;}}
for(const id of ["engine","budget","decodeBudget","radius","k","reference","runs"])$(id).addEventListener("change",()=>{clear();plan();lock(false);});
async function loadFile(f){
 if(busy)return;clear();file=null;lock(true);$("cancel").disabled=true;
 const before=$("before");before.width=before.height=1;before.hidden=true;$("plan").textContent="Select an image to estimate allocations.";
 try{
 if(!f){$("info").textContent="No image selected.";$("status").textContent="Choose an image.";return;}
 $("status").textContent="Reading a local snapshot without decoding…";
 const meta=await snapshotImage(f),w=meta.width,h=meta.height;
 file={blob:meta.blob,w,h,format:meta.format,encodedBytes:meta.encodedBytes};
 $("info").textContent=w+" × "+h+" px (encoded orientation) · "+mib(file.encodedBytes)+" encoded · "+meta.format.toUpperCase();
 $("status").textContent="Local snapshot ready. Original preview appears after starting the test.";plan();
 }catch(e){file=null;$("info").textContent="Image unavailable.";$("status").textContent=e.message;}finally{$("file").value="";lock(false);}
}
$("file").addEventListener("change",()=>loadFile($("file").files[0]));
$("sample").addEventListener("click",async()=>{
 if(busy)return;lock(true);const c=document.createElement("canvas");let blob;
 try{c.width=1080;c.height=2408;const g=c.getContext("2d");const grad=g.createLinearGradient(0,0,c.width,c.height);grad.addColorStop(0,"#eee8d5");grad.addColorStop(1,"#a8a18e");g.fillStyle=grad;g.fillRect(0,0,c.width,c.height);g.fillStyle="#232323";g.font="bold 48px sans-serif";g.fillText("CUPE document test",70,125);g.font="32px sans-serif";for(let i=0;i<34;i++){g.fillStyle=i%7===0?"#555":"#282828";g.fillText("Line "+(i+1)+" — adaptive threshold sample",70,230+i*59);}blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));if(!blob)throw Error("Sample encoding failed");$("file").value="";}catch(e){$("status").textContent=e.message;}finally{c.width=c.height=1;lock(false);}if(blob)await loadFile(blob);
});
function showOriginal(bitmap){
 const c=$("before"),scale=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));
 c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
 c.getContext("2d").drawImage(bitmap,0,0,c.width,c.height);c.hidden=false;
}

function drawPreview(data,w,h){const c=$("after"),scale=Math.min(1,1000/Math.max(w,h));c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));const ctx=c.getContext("2d"),im=ctx.createImageData(c.width,c.height);for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const v=data[Math.floor(y*h/c.height)*w+Math.floor(x*w/c.width)],i=4*(y*c.width+x);im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255;}ctx.putImageData(im,0,0);}
function finish(message){worker?.terminate();worker=null;$("status").textContent=message;lock(false);}
$("run").addEventListener("click",async()=>{
 if(busy||!file)return;clear();preparing=true;cancelRequested=false;lock(true);const current=++job;let bitmap,canvas;const start=performance.now();
 try{
 const opts=settings(),{blob}=file;let w=file.w,h=file.h;
 if(!Number.isInteger(opts.radius)||opts.radius<0||opts.radius>100||!Number.isFinite(opts.k)||opts.k<0||opts.k>1)throw Error("Check radius and sensitivity.");
 preflight(w,h,opts);
 // JPEG EXIF may rotate dimensions; reject either orientation that cannot fit.
 preflight(h,w,opts);
 $("status").textContent="Decoding full-resolution image…";
 bitmap=await createImageBitmap(blob);if(cancelRequested)throw Error("Cancelled.");if(!((bitmap.width===w&&bitmap.height===h)||(bitmap.width===h&&bitmap.height===w)))throw Error("Decoded dimensions differ from header.");
 w=bitmap.width;h=bitmap.height;const pre=preflight(w,h,opts);
 const decodeOnlyMs=performance.now()-start;
 $("status").textContent="Converting to grayscale…";
 const gray=new Uint8Array(w*h);
 canvas=document.createElement("canvas");canvas.width=w;canvas.height=Math.min(64,h);
 const ctx=canvas.getContext("2d",{willReadFrequently:true});
 for(let y=0;y<h;y+=64){const n=Math.min(64,h-y);ctx.fillStyle="#fff";ctx.fillRect(0,0,w,n);ctx.drawImage(bitmap,0,y,w,n,0,0,w,n);const rgba=ctx.getImageData(0,0,w,n).data;for(let i=0;i<w*n;i++){const j=4*i;gray[y*w+i]=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2]+128)>>8;}if((y/64)%8===7){await new Promise(resolve=>setTimeout(resolve,0));if(cancelRequested)throw Error("Cancelled.");}}
 canvas.width=canvas.height=1;
 const decodeMs=performance.now()-start;
 showOriginal(bitmap);if(cancelRequested)throw Error("Cancelled.");bitmap.close();bitmap=null;preparing=false;
 worker=new Worker("./worker.js",{type:"module"});$("cancel").disabled=false;
 worker.onerror=e=>{if(current===job)finish("Worker failed: "+e.message);};
 worker.onmessage=({data:d})=>{if(current!==job)return;if(d.type==="progress"){$("progress").value=d.value;$("status").textContent=d.stage+" · "+Math.round(d.value*100)+"%";}else if(d.type==="error"){finish(d.message);}else if(d.type==="done"){try{output=new Uint8Array(d.output);report={...d.report,decodeAndGrayscaleMs:decodeMs,decodeOnlyMs,decodePolicy:pre.decode,encodedDimensions:{width:file.w,height:file.h,format:file.format},device:{cores:navigator.hardwareConcurrency??null,memoryGiB:navigator.deviceMemory??null,userAgent:navigator.userAgent}};drawPreview(output,w,h);$("summary").textContent=Object.entries(report.medianMs).map(([mode,ms])=>mode+": "+ms.toFixed(1)+" ms / "+mib(report.samples[mode][0].trackedBytes)+" tracked").join(" · ")+" · Reference "+report.referenceStatus+(report.mismatchedPixelsAcrossRuns===null?"":" · "+report.mismatchedPixelsAcrossRuns+" pixel mismatches across pairs");$("report").textContent=JSON.stringify(report,null,2);$("progress").value=1;finish(report.mismatchedPixelsAcrossRuns>0?"Completed: parity FAILED.":"Completed.");}catch(e){clear();finish(e.message);}}};
 worker.postMessage({input:gray.buffer,w,h,...opts},[gray.buffer]);$("status").textContent="Processing…";
 }catch(e){preparing=false;finish(cancelRequested?"Cancelled.":e.name==="InvalidStateError"?"Snapshot decode failed. Choose a valid local image and retry.":e.message);}finally{bitmap?.close();if(canvas){canvas.width=canvas.height=1;}}
});
$("cancel").addEventListener("click",()=>{if(preparing){cancelRequested=true;$("cancel").disabled=true;$("status").textContent="Cancelling after current decode step…";return;}if(!worker)return;job++;clear();finish("Cancelled.");});
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
$("export").addEventListener("click",()=>{if(report)download(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}),"cupe-image-benchmark.json");});
$("save").addEventListener("click",async()=>{if(busy||!output||!file)return;lock(true);const c=document.createElement("canvas");try{const w=report.width,h=report.height;planDecode(w,h,settings().decodeBudget,file.encodedBytes);c.width=w;c.height=h;const ctx=c.getContext("2d");for(let y=0;y<h;y+=64){const n=Math.min(64,h-y),im=ctx.createImageData(w,n);for(let i=0;i<w*n;i++){const v=output[y*w+i],j=i*4;im.data[j]=im.data[j+1]=im.data[j+2]=v;im.data[j+3]=255;}ctx.putImageData(im,0,y);}const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));if(!blob)throw Error("PNG encoding failed.");download(blob,"cupe-sauvola.png");}catch(e){$("status").textContent=e.message;}finally{c.width=c.height=1;lock(false);}});
if("serviceWorker" in navigator){navigator.serviceWorker.register("../sw.js").then(()=>navigator.serviceWorker.ready).then(()=>{$("offline").textContent=navigator.serviceWorker.controller?"Offline cache active; verify airplane-mode reload.":"Cache installed; reload once online before offline testing.";}).catch(e=>{$("offline").textContent="Offline cache unavailable: "+e.message;});}else $("offline").textContent="Service worker unavailable.";
