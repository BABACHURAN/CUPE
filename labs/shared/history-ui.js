// Explicit local save only. This does not execute during engine processing.
export function bindHistory(getReport){
 const button=document.getElementById('historySave'),status=document.getElementById('historyStatus');if(!button||!status)return;
 button.disabled=false;button.onclick=async()=>{if(button.disabled)return;button.disabled=true;try{const report=getReport();if(!report||report.status==='running')throw Error('Complete a run first.');const {saveReport}=await import('./benchmark-store.js');const result=await saveReport(report);status.textContent=result.duplicate?'Already saved in Benchmark Center.':'Saved to local Benchmark Center.';}catch(e){status.textContent=String(e.message??e);}finally{button.disabled=false;}};
}
