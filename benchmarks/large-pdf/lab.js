let PDFDocument,pdfjsLib,active=false,report=null,runId=null,last=null,diagnosticOutput=null;
const variant=new URLSearchParams(location.search).get('variant')||'baseline';
function recordCleanup(value,page){report.cleanupResults.push({page,result:value===undefined?null:value});}
window.saveDiagnosticOutput=()=>{if(!diagnosticOutput)throw Error('No diagnostic output');const u=URL.createObjectURL(new Blob([diagnosticOutput],{type:'application/pdf'}));const a=document.createElement('a');a.href=u;a.download='diagnostic.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);};
const $=id=>document.getElementById(id);
async function libPdfLib(){if(PDFDocument)return;await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='lib-3.js';s.onload=resolve;s.onerror=reject;document.head.append(s)});PDFDocument=window.PDFLib.PDFDocument;}
async function libPdfJs(){if(pdfjsLib)return pdfjsLib;pdfjsLib=await import('./lib-6.mjs');pdfjsLib.GlobalWorkerOptions.workerSrc=new URL('lib-7.mjs',location.href).href;return pdfjsLib;}
async function loadPdfDoc(data){const task=pdfjsLib.getDocument({data,isEvalSupported:false,enableXfa:false,useSystemFonts:true});const doc=await task.promise;if(typeof doc.destroy!=='function'){try{doc.destroy=()=>task.destroy()}catch{}}return doc;}
function assertPdfBytes(b){if(new TextDecoder().decode(b.subarray(0,5))!=='%PDF-')throw Error('Invalid PDF header');}
function releaseCanvas(cv){try{cv.width=cv.height=1}catch{}}
function opStale(){return false}
function stage(name,page=0,total=0){last={runId,stage:name,page,total,wallMs:Date.now(),elapsedMs:performance.now()-report.startPerf};report.last=last;$('status').textContent=JSON.stringify(last,null,2);if(total)$('progress').value=page/total;
 // Local host records checkpoints even if browser crashes. No document content.
 if(true){console.log('STEP0 '+JSON.stringify(last));try{navigator.sendBeacon('/events',JSON.stringify(last))}catch{}}
}
async function runBaseline(file,mode){if(active)throw Error('Busy');active=true;runId=crypto.randomUUID();diagnosticOutput=null;report={variant,cleanupResults:[],revision:'alpha6-step0-v2-per-page',runId,mode,fixture:file.name,sourceBytes:file.size,startWallMs:Date.now(),startPerf:performance.now(),environment:{userAgent:navigator.userAgent,deviceMemoryGiB:navigator.deviceMemory??null,hardwareConcurrency:navigator.hardwareConcurrency??null},complete:false};$('run').disabled=true;$('export').disabled=true;
 try{stage('read-file');const buf=new Uint8Array(await file.arrayBuffer());assertPdfBytes(buf);stage('file-read');let bytes;
 if(mode==='light'){stage('load-pdflib');await libPdfLib();stage('parse-light');const doc=await PDFDocument.load(buf,{ignoreEncryption:true});stage('serialize-light',0,doc.getPageCount());bytes=await doc.save({useObjectStreams:true});}
 else{const [dpi,q]=mode==='small'?[110,.6]:[150,.75];bytes=await (variant==='page-cleanup'?rasterizePdfCleanup:rasterizePdf)(buf,dpi,q,()=>{},null);}
 if(new URLSearchParams(location.search).get('capture')==='1')diagnosticOutput=bytes;report.outputBytes=bytes.length;report.complete=true;stage('complete');report.elapsedMs=performance.now()-report.startPerf;
 }catch(e){report.error={name:e.name,message:String(e.message??e),at:last};stage('error');report.elapsedMs=performance.now()-report.startPerf;}
 finally{active=false;$('export').disabled=false;$('status').textContent=JSON.stringify(report,null,2);console.log('STEP0_REPORT '+JSON.stringify(report));try{navigator.sendBeacon('/events',JSON.stringify({type:'report',...report}))}catch{}}
 return report;
}
$('run').onclick=()=>{const f=$('file').files[0];if(f)runBaseline(f,$('mode').value)};
$('export').onclick=()=>{if(!report)return;const u=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='alpha6-step0-'+runId+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000)};
