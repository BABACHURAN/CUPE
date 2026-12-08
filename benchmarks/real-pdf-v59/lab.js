import {compressLargeResearch} from '../../src/pdf/v5/large-research.js';
import {createMemoryMonitor} from '../codec-suite-v34/memory.js';
const $=id=>document.getElementById(id),MiB=1048576;
let busy=false,controller=null,result=null,report=null,url=null;
const status=s=>$('status').textContent=s;
function sync(){$('run').disabled=busy||!$('file').files.length||!!result;$('cancel').disabled=!busy;$('file').disabled=busy||!!result;$('mode').disabled=busy||!!result;$('large').disabled=busy||!!result;$('pdf').disabled=busy||!result||result.selected==='original';$('report').disabled=busy||!report;$('clear').disabled=busy||!result;}
function download(blob,name){if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();}
$('file').onchange=()=>{report=null;$('result').textContent='';sync();};
$('cancel').onclick=()=>controller?.abort();
$('clear').onclick=async()=>{busy=true;sync();try{if(url)URL.revokeObjectURL(url);url=null;const ok=await result?.release?.();if(ok===false)throw Error('OPFS cleanup failed');result=null;status('Temporary output released.');}catch(e){status(String(e.message??e));}finally{busy=false;sync();}};
$('pdf').onclick=()=>result&&download(result.blob,'cupe-v59-candidate.pdf');
$('report').onclick=()=>report&&download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'cupe-v59-'+Date.now()+'.json');
$('run').onclick=async()=>{const f=$('file').files[0];if(busy||result||!f)return;if(f.size>48*MiB&&!$('large').checked){status('Large-file opt-in required.');return;}
 busy=true;controller=new AbortController();const signal=controller.signal,start=performance.now(),monitor=createMemoryMonitor($('memory'));monitor.start();sync();
 report={revision:'alpha6-v59-r1',sourceBytes:f.size,mode:$('mode').value,device:{memoryHintGiB:navigator.deviceMemory??null,cores:navigator.hardwareConcurrency??null},status:'running'};
 try{status('Preparing OPFS transaction…');const r=await compressLargeResearch(f,{mode:report.mode,signal,onProgress:({page,total})=>{$('progress').value=100*page/total;status('Processed '+page+' / '+total+' pages');},onStage:e=>monitor.mark(e.stage)});
 const {blob,release,...stats}=r;report={...report,...stats,status:'complete'};if(r.selected!=='original')result=r;else await r.release?.();status(r.selected==='original'?'Original retained: '+r.reason:'Candidate ready; independent verification required.');$('progress').value=100;
 }catch(e){report.status=signal.aborted?'cancelled':'failed';report.reason=String(e.message??e);status(report.status+': '+report.reason);}
 finally{report.wallMs=performance.now()-start;report.memory=monitor.stop();$('result').textContent=JSON.stringify({status:report.status,selected:report.selected,sourceBytes:report.sourceBytes,outputBytes:report.outputBytes,changedImages:report.changedImages,batches:report.batches?.length,reason:report.reason,wallMs:Math.round(report.wallMs),codecs:report.decisions?.reduce((a,d)=>(a[d.selected]=(a[d.selected]??0)+1,a),{})},null,2);busy=false;controller=null;sync();}
};sync();