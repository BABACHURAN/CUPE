import {planSauvola} from "../src/image/sauvola.js";
const $=id=>document.getElementById(id),MIB=1048576,MAX=12000000;
let file=null,originalUrl=null,worker=null,output=null,report=null,busy=false,job=0;
const controls=["file","budget","radius","k","reference","runs"];
const mib=n=>(n/MIB).toFixed(2)+" MiB";
function lock(value){busy=value;for(const id of controls)$(id).disabled=value;$("run").disabled=value||!file;$("cancel").disabled=!value||!worker;$("export").disabled=value||!report;$("save").disabled=value||!output;}
function clear(){output=null;report=null;$("summary").textContent="";$("report").textContent="No results.";$("after").width=1;$("after").height=1;$("progress").value=0;}
function settings(){return {budget:Number($("budget").value)*MIB,reference:Number($("reference").value)*MIB,radius:Number($("radius").value),k:Number($("k").value),runs:Number($("runs").value)};}
function plan(){if(!file)return;try{const {budget,radius}=settings(),p=planSauvola(file.w,file.h,radius,budget);$("plan").textContent="Band height: "+p.bandRows+" rows · tracked estimate "+mib(p.trackedBytes)+" · full-frame estimate "+mib(file.w*file.h+16*(file.w+1)*(file.h+1));}catch(e){$("plan").textContent=e.message;}}
for(const id of ["budget","radius","k","reference","runs"])$(id).addEventListener("change",()=>{clear();plan();lock(false);});
$("file").addEventListener("change",async()=>{
 if(busy)return;clear();file=null;lock(true);$("cancel").disabled=true;
 if(originalUrl){URL.revokeObjectURL(originalUrl);originalUrl=null;}$("before").removeAttribute("src");$("before").hidden=true;
 const f=$("file").files[0];let bitmap;
 try{
 if(!f){$("info").textContent="No image selected.";return;}
 if(!["image/jpeg","image/png","image/webp"].includes(f.type))throw Error("Choose a JPEG, PNG or WebP image.");
 $("status").textContent="Inspecting image…";
 bitmap=await createImageBitmap(f);
 const w=bitmap.width,h=bitmap.height;
 if(w*h>MAX)throw Error("Image exceeds 12 megapixels. Choose a smaller file; no automatic resizing.");
 file={blob:f,w,h};
 const scale=Math.min(1,1000/Math.max(w,h)),preview=document.createElement("canvas");
 preview.width=Math.max(1,Math.round(w*scale));preview.height=Math.max(1,Math.round(h*scale));
 preview.getContext("2d").drawImage(bitmap,0,0,preview.width,preview.height);
 const blob=await new Promise(resolve=>preview.toBlob(resolve,"image/png"));
 preview.width=preview.height=1;
 if(blob){originalUrl=URL.createObjectURL(blob);$("before").src=originalUrl;$("before").hidden=false;}
 $("info").textContent=w+" × "+h+" px · "+mib(f.size)+" encoded · "+mib(w*h)+" grayscale";
 $("status").textContent="Ready.";plan();
 }catch(e){file=null;$("info").textContent="Image unavailable.";$("status").textContent=e.message;}finally{bitmap?.close();lock(false);}
});
function drawPreview(data,w,h){const c=$("after"),scale=Math.min(1,1000/Math.max(w,h));c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));const ctx=c.getContext("2d"),im=ctx.createImageData(c.width,c.height);for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const v=data[Math.floor(y*h/c.height)*w+Math.floor(x*w/c.width)],i=4*(y*c.width+x);im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255;}ctx.putImageData(im,0,0);}
function finish(message){worker?.terminate();worker=null;$("status").textContent=message;lock(false);}
$("run").addEventListener("click",async()=>{
 if(busy||!file)return;clear();lock(true);const current=++job;let bitmap,canvas;const start=performance.now();
 try{
 const opts=settings(),{w,h,blob}=file;
 if(!Number.isInteger(opts.radius)||opts.radius<0||opts.radius>100||!Number.isFinite(opts.k)||opts.k<0||opts.k>1)throw Error("Check radius and sensitivity.");
 planSauvola(w,h,opts.radius,opts.budget);
 $("status").textContent="Decoding full-resolution image…";
 bitmap=await createImageBitmap(blob);if(bitmap.width!==w||bitmap.height!==h)throw Error("Image dimensions changed.");
 const gray=new Uint8Array(w*h);
 canvas=document.createElement("canvas");canvas.width=w;canvas.height=Math.min(64,h);
 const ctx=canvas.getContext("2d",{willReadFrequently:true});
 for(let y=0;y<h;y+=64){const n=Math.min(64,h-y);ctx.fillStyle="#fff";ctx.fillRect(0,0,w,n);ctx.drawImage(bitmap,0,y,w,n,0,0,w,n);const rgba=ctx.getImageData(0,0,w,n).data;for(let i=0;i<w*n;i++){const j=4*i;gray[y*w+i]=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2]+128)>>8;}}
 bitmap.close();bitmap=null;canvas.width=canvas.height=1;
 const decodeMs=performance.now()-start;
 worker=new Worker("./worker.js",{type:"module"});$("cancel").disabled=false;
 worker.onerror=e=>{if(current===job)finish("Worker failed: "+e.message);};
 worker.onmessage=({data:d})=>{if(current!==job)return;if(d.type==="progress"){$("progress").value=d.value;$("status").textContent=d.stage+" · "+Math.round(d.value*100)+"%";}else if(d.type==="error"){finish(d.message);}else if(d.type==="done"){try{output=new Uint8Array(d.output);report={...d.report,decodeAndGrayscaleMs:decodeMs,device:{cores:navigator.hardwareConcurrency??null,memoryGiB:navigator.deviceMemory??null,userAgent:navigator.userAgent}};drawPreview(output,w,h);const b=report.medianMs.banded,r=report.medianMs.reference,p=report.samples.banded[0].trackedBytes;$("summary").textContent="Banded median "+b.toFixed(1)+" ms · "+mib(p)+" tracked"+(r===null?" · Reference "+report.referenceStatus:" · Reference median "+r.toFixed(1)+" ms · "+report.mismatchedPixelsAcrossRuns+" pixel mismatches across runs");$("report").textContent=JSON.stringify(report,null,2);$("progress").value=1;finish(report.mismatchedPixelsAcrossRuns>0?"Completed: parity FAILED.":"Completed.");}catch(e){clear();finish(e.message);}}};
 worker.postMessage({input:gray.buffer,w,h,...opts},[gray.buffer]);$("status").textContent="Processing…";
 }catch(e){finish(e.message);}finally{bitmap?.close();if(canvas){canvas.width=canvas.height=1;}}
});
$("cancel").addEventListener("click",()=>{if(!worker)return;job++;clear();finish("Cancelled.");});
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
$("export").addEventListener("click",()=>{if(report)download(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}),"cupe-image-benchmark.json");});
$("save").addEventListener("click",async()=>{if(busy||!output||!file)return;lock(true);const c=document.createElement("canvas");try{const {w,h}=file;c.width=w;c.height=h;const ctx=c.getContext("2d");for(let y=0;y<h;y+=64){const n=Math.min(64,h-y),im=ctx.createImageData(w,n);for(let i=0;i<w*n;i++){const v=output[y*w+i],j=i*4;im.data[j]=im.data[j+1]=im.data[j+2]=v;im.data[j+3]=255;}ctx.putImageData(im,0,y);}const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));if(!blob)throw Error("PNG encoding failed.");download(blob,"cupe-sauvola.png");}catch(e){$("status").textContent=e.message;}finally{c.width=c.height=1;lock(false);}});
if("serviceWorker" in navigator){navigator.serviceWorker.register("../sw.js").then(()=>navigator.serviceWorker.ready).then(()=>{$("offline").textContent=navigator.serviceWorker.controller?"Offline cache active; verify airplane-mode reload.":"Cache installed; reload once online before offline testing.";}).catch(e=>{$("offline").textContent="Offline cache unavailable: "+e.message;});}else $("offline").textContent="Service worker unavailable.";
