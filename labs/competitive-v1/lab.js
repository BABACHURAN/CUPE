const $=id=>document.getElementById(id),MiB=1048576,sourceCap=24*MiB,outputCap=32*MiB;
const asset='../alpha6-v1/benchmarks/phone-compression/';
let source=null,sourceInfo=null,cupe=null,generatedName=null,root=null,busy=false,activeWorker=null,cancelJob=null,results=[];
const status=s=>{$('status').textContent=s;};
const mb=n=>(n/1e6).toFixed(2);
function sync(){for(const id of ['generate','source','compare','run','downloadSource','downloadCupe','report','reset'])$(id).disabled=busy||(['compare','run','downloadSource','report','reset'].includes(id)&&!source)||id==='downloadCupe'&&!cupe;$('cancel').disabled=!activeWorker;}
function task(path,message,onProgress){
 return new Promise((resolve,reject)=>{
  let worker;try{worker=new Worker(new URL(asset+path,import.meta.url),{type:'module'});}catch(e){reject(e);return;}
  activeWorker=worker;let done=false,timer;
  function finish(error,r){if(done)return;done=true;clearTimeout(timer);worker.terminate();activeWorker=null;cancelJob=null;sync();error?reject(error):resolve(r);}
  cancelJob=()=>finish(Error('Cancelled'));timer=setTimeout(()=>finish(Error('Worker timeout')),120000);
  worker.onmessage=({data:m})=>m?.progress!==undefined?onProgress(m.progress,m.total):m?.ok?finish(null,m):finish(Error(m?.error??'Worker failure'));
  worker.onerror=()=>finish(Error('Worker load or execution failed'));worker.onmessageerror=()=>finish(Error('Worker message error'));sync();try{worker.postMessage(message);}catch(e){finish(e);}
 });
}
async function identity(file,cap){
 if(!(file instanceof Blob)||!file.size||file.size>cap)throw Error('File exceeds '+cap/MiB+' MiB cap or is empty');
 if(!new TextDecoder().decode(await file.slice(0,5).arrayBuffer()).startsWith('%PDF-'))throw Error('Not a PDF header');
 const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return {bytes:file.size,sha256:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')};
}
function save(file,name){const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function clean(){
 source=null;sourceInfo=null;cupe=null;results=[];if(generatedName&&root){await root.removeEntry(generatedName,{recursive:true});generatedName=null;}
 for(const id of ['source','toolbox','adobe','toolboxMode','adobeMode','toolboxTime','adobeTime'])$(id).value='';
 $('confirmed').checked=false;$('identity').textContent='No source selected.';render();
}
function render(){
 $('rows').replaceChildren();
 for(const r of results){const tr=document.createElement('tr');for(const v of [r.engine,mb(r.bytes),(100*(1-r.bytes/sourceInfo.bytes)).toFixed(2)+'%',r.seconds===null?'—':r.seconds.toFixed(2)]){const td=document.createElement('td');td.textContent=v;tr.append(td);}$('rows').append(tr);}
}
async function guarded(fn){if(busy)return;busy=true;sync();try{await fn();}catch(e){status(String(e.message??e));}finally{busy=false;sync();}}
async function setSource(file){sourceInfo=await identity(file,sourceCap);source=file;results=[];cupe=null;$('identity').textContent=mb(file.size)+' MB\nSHA-256: '+sourceInfo.sha256;render();status('Source ready. Download it before external compression.');}
$('generate').onclick=()=>guarded(async()=>{
 await clean();if(!navigator.storage?.getDirectory)throw Error('OPFS unavailable');
 const q=await navigator.storage.estimate();if(!Number.isFinite(q.quota)||!Number.isFinite(q.usage)||q.quota-q.usage<96*MiB)throw Error('Insufficient estimated storage');
 root=await navigator.storage.getDirectory();generatedName='cupe-competitive-'+crypto.randomUUID();
 try{const r=await task('fixture-worker.js',{name:generatedName,pages:2,width:2660},(p,t)=>{$('progress').value=100*p/t;status('Generating '+p+'/'+t);});await setSource(r.file);}
 catch(e){try{await root.removeEntry(generatedName,{recursive:true});generatedName=null;}catch{}throw e;}
});
$('source').onchange=()=>{const file=$('source').files[0];if(file)guarded(async()=>{await clean();await setSource(file);});};
$('run').onclick=()=>guarded(async()=>{
 const t=performance.now();const r=await task('direct-worker.js',{file:source,cap:sourceCap,imageCap:16*MiB},(p,total)=>{$('progress').value=100*p/total;status('CUPE '+p+'/'+total);});const seconds=(performance.now()-t)/1000;
 const info=await identity(r.blob,outputCap);cupe=r.blob;
 results=results.filter(x=>x.engine!=='CUPE');results.unshift({engine:'CUPE',...info,seconds,mode:r.stats.selected,reason:r.stats.reason,changedImages:r.stats.changedImages,quality:r.stats.selected==='lossless-scan'?'internal exact raw-image verification':'original retained',timing:'measured local wall time'});render();status(r.stats.selected==='lossless-scan'?'CUPE completed.':'CUPE retained original: '+r.stats.reason);
});
$('compare').onclick=()=>guarded(async()=>{
 if(!$('confirmed').checked)throw Error('Confirm that the exact original was used.');
 const imported=[];
 for(const [id,engine] of [['toolbox','Toolbox'],['adobe','Adobe']]){
  const file=$(id).files[0];if(!file)continue;const info=await identity(file,outputCap);
  const value=$(id+'Time').value,seconds=value===''?null:Number(value);
  if(seconds!==null&&(!Number.isFinite(seconds)||seconds<0))throw Error('Invalid elapsed time');
  imported.push({engine,...info,seconds,mode:$(id+'Mode').value.trim(),sourceIdentity:'user attested',quality:'not independently validated',timing:'user-reported'});
 }
 if(!imported.length)throw Error('Choose at least one external output');
 results=[...results.filter(r=>r.engine==='CUPE'),...imported];render();status('External results recorded. Independent quality checks still required.');
});
$('cancel').onclick=()=>cancelJob?.();$('downloadSource').onclick=()=>source&&save(source,'cupe-source-'+sourceInfo.sha256.slice(0,12)+'.pdf');$('downloadCupe').onclick=()=>cupe&&save(cupe,'cupe-lossless.pdf');$('reset').onclick=()=>guarded(async()=>{await clean();status('Session cleared');});$('report').onclick=()=>sourceInfo&&save(new Blob([JSON.stringify({revision:'competitive-v1',date:new Date().toISOString(),source:sourceInfo,results,device:{deviceMemoryGiB:navigator.deviceMemory??null,logicalCores:navigator.hardwareConcurrency??null},limitations:'External identity user attested; no independent render or text comparison; no PSS measurement.'},null,2)],{type:'application/json'}),'cupe-competitive-report.json');
sync();
