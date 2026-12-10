import {createResourceLedger,resourceKeys} from './resource-ledger.mjs';
// C23: scheduler owns its ledger. Trusted tasks must finish all resource use
// before cleanup resolves; result values cannot retain admitted resources.
// Cancellation is cooperative: no forced release, no claimed OS enforcement.
export function createTaskScheduler({capacity,maxPending=32,maxActive=4,maxBypass=8}={}){
 for(const n of [maxPending,maxActive,maxBypass])if(!Number.isSafeInteger(n)||n<1||n>65536)throw RangeError('Invalid scheduler limit');
 const ledger=createResourceLedger(capacity),cap=ledger.stats().capacity;
 const pending=[],active=new Map(),quarantine=new Map();
 let serial=0,closed=false,poisoned=false,pumping=false,closePromise=null,submitted=0,finished=0,peakPending=0,peakActive=0;
 const abortError=()=>new Error('Scheduler closed');
 function detach(j){j.external?.removeEventListener('abort',j.abort);}
 function rejectPending(reason){for(const j of pending.splice(0)){detach(j);j.reject(reason);}}
 function pump(){
  if(pumping||closed||poisoned)return;pumping=true;
  try{while(pending.length&&active.size<maxActive){
   // Oldest aged job becomes a barrier: reserve nothing behind it until it fits.
   // Age is dispatch count, not wall time. No preemption of already-running tasks.
   const aged=pending.find(j=>j.bypassed>=maxBypass);
   let j=null;
   if(aged){if(ledger.canReserve(aged.resources))j=aged;}
   else for(const candidate of pending){
    if((!j||candidate.priority>j.priority)&&ledger.canReserve(candidate.resources)){j=candidate;if(j.priority===2)break;}
   }
   if(!j)break;
   const lease=ledger.reserve(j.resources,{label:j.label});pending.splice(pending.indexOf(j),1);
   for(const other of pending)other.bypassed=Math.min(maxBypass,other.bypassed+1);
   j.lease=lease;active.set(j.id,j);peakActive=Math.max(peakActive,active.size);
   j.done=Promise.resolve().then(async()=>{
    let value,error,failed=false;
    try{j.controller.signal.throwIfAborted();value=await j.run({signal:j.controller.signal,resources:lease.resources});j.controller.signal.throwIfAborted();}
    catch(e){failed=true;error=e;}
    try{await j.cleanup();}
    catch(e){poisoned=true;quarantine.set(j.id,j);rejectPending(new Error('Scheduler poisoned: cleanup failed'));error=new AggregateError(failed?[error,e]:[e],'Task cleanup failed; reservation retained');failed=true;}
    if(!quarantine.has(j.id))lease.release();
    if(!failed&&j.controller.signal.aborted){failed=true;error=j.controller.signal.reason;}
    detach(j);active.delete(j.id);finished++;if(failed)j.reject(error);else j.resolve(value);pump();
   });
  }}finally{pumping=false;}
 }
 function submit({resources,priority=0,label='task',run,cleanup,signal}={}){
  try{
   if(closed||poisoned)throw Error('Scheduler closed or poisoned');
   if(typeof run!=='function'||typeof cleanup!=='function')throw TypeError('Task and cleanup required');
   if(!Number.isSafeInteger(priority)||priority<0||priority>2)throw RangeError('Invalid priority');
   if(typeof label!=='string'||!label.length||label.length>80)throw TypeError('Invalid label');
   if(signal&&(!(signal instanceof AbortSignal)))throw TypeError('Invalid signal');
   signal?.throwIfAborted();
   if(!resources||typeof resources!=='object'||Array.isArray(resources))throw TypeError('Resource vector required');
   const requested={};for(const k of Reflect.ownKeys(resources)){if(!resourceKeys.includes(k))throw TypeError('Unknown resource dimension');const n=resources[k];if(!Number.isSafeInteger(n)||n<0||n>cap[k])throw RangeError('Task exceeds resource capacity');requested[k]=n;}
   if(!Object.values(requested).some(n=>n>0))throw RangeError('Empty resource reservation');
   if(pending.length>=maxPending)throw Error('Scheduler queue full');
   if(serial===Number.MAX_SAFE_INTEGER)throw Error('Task identifier exhausted');
   const controller=new AbortController();
   return new Promise((resolve,reject)=>{
    const j={id:++serial,resources:requested,priority,label,run,cleanup,external:signal,controller,resolve,reject,bypassed:0};
    j.abort=()=>{controller.abort(signal.reason);const i=pending.indexOf(j);if(i>=0){pending.splice(i,1);detach(j);reject(signal.reason);pump();}};
    signal?.addEventListener('abort',j.abort,{once:true});pending.push(j);submitted++;peakPending=Math.max(peakPending,pending.length);
    if(signal?.aborted)j.abort();else pump();
   });
  }catch(e){return Promise.reject(e);}
 }
 // Close drains every running task. A failed cleanup is quarantined and is
 // retried only by an explicit subsequent close; cleanup must be retry-safe.
 function close(){
  if(closePromise)return closePromise;closed=true;rejectPending(abortError());
  const retry=[...quarantine.values()];
  closePromise=Promise.resolve().then(async()=>{
   await Promise.allSettled([...active.values()].map(j=>j.done));
   const errors=[];for(const j of retry){try{await j.cleanup();j.lease.release();quarantine.delete(j.id);}catch(e){errors.push(e);}}
   if(quarantine.size)throw new AggregateError(errors,'Unconfirmed task cleanup: '+quarantine.size);
   ledger.close();
  }).finally(()=>{closePromise=null;});
  for(const j of active.values())j.controller.abort(abortError());
  return closePromise;
 }
 return Object.freeze({submit,close,stats:()=>({pending:pending.length,active:active.size,quarantined:quarantine.size,closed,poisoned,submitted,finished,peakPending,peakActive,ledger:ledger.stats()})});
}
