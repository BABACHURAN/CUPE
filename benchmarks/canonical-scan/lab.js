import {optimizeCanonicalScan} from '../../src/pdf/canonical-scan-lossless.js';
const $=id=>document.getElementById(id);
let output=null;
$('run').onclick=async()=>{
 const file=$('file').files[0];if(!file)return;
 $('run').disabled=true;$('export').disabled=true;output=null;
 const started=performance.now(),runId=crypto.randomUUID();
 const mark=(stage,page=0,total=0)=>console.log('STEP0 '+JSON.stringify({runId,stage,page,total,wallMs:Date.now(),elapsedMs:performance.now()-started}));
 let report={complete:false,sourceBytes:file.size};
 try{
  mark('inspect');
  const {blob,...stats}=await optimizeCanonicalScan(file,{onProgress:({page,total})=>mark('verified-image',page,total)});
  output=blob;report={...stats,complete:true};
  mark('complete');
 }catch(e){report.error={name:e.name,message:String(e.message??e)};mark('error');}
 $('status').textContent=JSON.stringify(report);$('export').disabled=false;$('run').disabled=false;
};
window.saveDiagnosticOutput=()=>{
 if(!output)throw Error('No output');
 const url=URL.createObjectURL(output),a=document.createElement('a');a.href=url;a.download='canonical.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
};
