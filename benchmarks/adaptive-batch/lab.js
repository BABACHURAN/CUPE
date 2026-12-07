import {optimizeCanonicalScan} from '../../src/pdf/canonical-scan-lossless.js';
import {compressAdaptiveBatches} from '../../src/pdf/adaptive-batch.js';
const $=id=>document.getElementById(id);
let output=null,release=null,controller=null;
$('cancel').onclick=()=>controller?.abort();
$('run').onclick=async()=>{
 const file=$('file').files[0];if(!file)return;
 $('run').disabled=true;$('export').disabled=true;$('cancel').disabled=false;output=null;
 const started=performance.now(),runId=crypto.randomUUID(),variant=new URLSearchParams(location.search).get('variant')??'baseline';
 const mark=(stage,page=0,total=0)=>console.log('STEP0 '+JSON.stringify({runId,stage,page,total,wallMs:Date.now(),elapsedMs:performance.now()-started}));
 let report={complete:false,sourceBytes:file.size,variant};controller=new AbortController();
 try{
  if(release){await release();release=null;}
  mark('inspect');
  const opts={signal:controller.signal,onProgress:({page,total})=>mark('verified-image',page,total)};
  const {blob,release:done,...stats}=variant==='baseline'?await optimizeCanonicalScan(file,opts):await compressAdaptiveBatches(file,{...opts,cooldownMs:variant==='abp-zero'?0:1000,onStage:({stage,page,total})=>mark(stage,page,total)});
  release=done;output=blob;report={...stats,variant,complete:true};
  mark('complete');
 }catch(e){report.error={name:e.name,message:String(e.message??e)};mark('error');}
 $('status').textContent=JSON.stringify(report);$('export').disabled=false;$('run').disabled=false;$('cancel').disabled=true;controller=null;
};
window.saveDiagnosticOutput=()=>{
 if(!output)throw Error('No output');
 const url=URL.createObjectURL(output),a=document.createElement('a');a.href=url;a.download='abp.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
};
window.releaseDiagnosticOutput=async()=>{output=null;if(release){const ok=await release();release=null;return ok;}return true;};
