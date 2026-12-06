import {createRuntime} from "../src/core/runtime.js";
import {compare} from "../benchmarks/runner.js";
const run=document.querySelector("#run"), cancel=document.querySelector("#cancel"), result=document.querySelector("#result");
let controller;
run.addEventListener("click", async ()=>{
 controller=new AbortController(); run.disabled=true; cancel.disabled=false;
 const signal=controller.signal, runtime=createRuntime();
 const smoke=async()=>{await new Promise(resolve=>setTimeout(resolve,0));signal.throwIfAborted();return runtime.run(({reserve})=>{const release=reserve(4096);try{return new Uint8Array(4096).length;}finally{release();}},{signal});};
 try{result.textContent="Running synthetic test…";const report=await compare({baseline:smoke,candidate:smoke,signal});result.textContent=JSON.stringify({kind:"synthetic smoke test; identical tasks, not a Toolbox comparison",...report},null,2);}
 catch(e){result.textContent=e.name==="AbortError"?"Cancelled":String(e);}
 finally{run.disabled=false;cancel.disabled=true;controller=null;}
});
cancel.addEventListener("click",()=>controller?.abort());
