import {createResourceLedger,resourceKeys} from './resource-ledger.mjs';
import {createTaskScheduler} from './task-scheduler.mjs';
import {createBudget,runBounded} from './bounded-runtime.mjs';
import {runFixedLanes} from './fixed-lanes.mjs';

// C26: one batch at a time; trusted, cooperative adapters. No OS resource cap.
// Simple routes reserve fixed lanes once; complex tasks use C23 per-task admission.
export function selectCoreRoute({mode='auto',interactive=true,allowDirect=false,variableResources=false,priority=false}={}){
 if(!['auto','direct','bounded','scheduler'].includes(mode)||[interactive,allowDirect,variableResources,priority].some(v=>typeof v!=='boolean'))throw TypeError('Invalid core policy');
 const complex=variableResources||priority;
 if(mode==='direct'&&(interactive||!allowDirect||complex))throw Error('Direct route requires explicit trusted noninteractive fixed work');
 if(mode==='bounded'&&complex)throw Error('Complex work requires scheduler');
 if(mode!=='auto')return mode;
 return complex?'scheduler':!interactive&&allowDirect?'direct':'bounded';
}
function fixedVector(v,cap){
 if(!v||typeof v!=='object'||Array.isArray(v))throw TypeError('Fixed resource vector required');
 const result=Object.fromEntries(resourceKeys.map(k=>[k,0]));
 for(const k of Reflect.ownKeys(v)){if(!resourceKeys.includes(k))throw TypeError('Unknown resource dimension');const n=v[k];if(!Number.isSafeInteger(n)||n<0||n>cap[k])throw RangeError('Task exceeds capacity');result[k]=n;}
 if(!Object.values(result).some(n=>n>0))throw RangeError('Empty reservation');return Object.freeze(result);
}
const scalar=v=>v===undefined||v===null||['number','boolean','string'].includes(typeof v);
export function createUnifiedCore({capacity,maxActive=4,maxPending=32,maxBypass=8,boundedStrategy='legacy'}={}){
 if(!['legacy','fixed-lanes'].includes(boundedStrategy))throw TypeError('Invalid bounded strategy');
 const ledger=createResourceLedger(capacity),cap=ledger.stats().capacity;
 for(const n of [maxActive,maxPending,maxBypass])if(!Number.isSafeInteger(n)||n<1||n>65536)throw RangeError('Invalid core limit');
 let closed=false,active=null,closing=null,held=null,quarantine=[],heldScheduler=null,heldTransaction=null,last=null;
 function runBatch({items,driver,policy={},resources,signal,onResult,transaction}={}){
  if(closed||active||held||heldScheduler||heldTransaction)return Promise.reject(Error('Core closed, busy or quarantined'));
  if(!items||typeof items[Symbol.iterator]!=='function'||!driver||typeof driver.run!=='function'||typeof driver.cleanup!=='function'||(onResult!==undefined&&typeof onResult!=='function'))return Promise.reject(TypeError('Iterable, driver and cleanup required'));
  if(signal&&!(signal instanceof AbortSignal))return Promise.reject(TypeError('Invalid signal'));
  let route,fixed,lanes,txResources,taskCap=cap;
  try{route=selectCoreRoute(policy);signal?.throwIfAborted();
   if(transaction!==undefined){if(!transaction||onResult!==undefined||['stage','commit','rollback'].some(k=>typeof transaction[k]!=='function'))throw TypeError('Transaction requires stage, commit, rollback and exclusive result ownership');txResources=fixedVector(transaction.resources,cap);taskCap=Object.fromEntries(resourceKeys.map(k=>[k,cap[k]-txResources[k]]));}
   if((policy.interactive??true)&&driver.execution!=='worker')throw Error('Interactive jobs require a worker-isolated adapter');if(route==='scheduler'){if(typeof driver.resources!=='function')throw TypeError('Scheduler resource estimator required');}else{fixed=fixedVector(resources,taskCap);lanes=route==='direct'?1:maxActive;for(const k of resourceKeys)if(fixed[k])lanes=Math.min(lanes,Math.floor(taskCap[k]/fixed[k]));if(lanes<1)throw RangeError('No admissible lanes');}}
  catch(e){return Promise.reject(e);}
  const controller=new AbortController(),abort=()=>controller.abort(signal.reason),check=()=>controller.signal.throwIfAborted();
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
  const job={controller,promise:null,scheduler:null};active=job;
  job.promise=Promise.resolve().then(async()=>{
   let completed=0,submitted=0,primary,failed=false,scheduler=null,lease=null,txLease=null,txState=transaction?'not-admitted':'none';
   const fail=e=>{if(!failed){failed=true;primary=e;controller.abort(e);}};
   const context=(index,requested,taskSignal)=>({index,resources:requested,signal:taskSignal});
   const execute=async(item,ctx)=>{ctx.signal.throwIfAborted();const value=await driver.run(item,ctx);if(!scalar(value))throw TypeError('Only scalar metadata may leave an admitted task');ctx.signal.throwIfAborted();return value;};
   const publish=async(value,ctx)=>{ctx.signal.throwIfAborted();if(transaction)await transaction.stage(value,{index:ctx.index,signal:ctx.signal});else if(onResult)await onResult(value,{index:ctx.index,signal:ctx.signal});ctx.signal.throwIfAborted();completed++;};
   const simple=async(item,index)=>{
    const ctx=context(index,fixed,controller.signal);let value,error,bad=false;
    try{value=await execute(item,ctx);}catch(e){bad=true;error=e;fail(e);}
    try{await driver.cleanup(item,ctx);}catch(e){quarantine.push({item,ctx,error:e,cleanup:driver.cleanup.bind(driver)});error=new AggregateError(bad?[error,e]:[e],'Task cleanup failed; fixed lanes retained');bad=true;fail(error);}
    if(bad)throw error;await publish(value,ctx);
   };
   try{
    check();
    if(transaction){txLease=ledger.reserve(txResources,{label:'output-transaction'});txState='staging';}
    if(route==='scheduler'){
     scheduler=createTaskScheduler({capacity:taskCap,maxActive,maxPending,maxBypass});job.scheduler=scheduler;
     const iterator=items[Symbol.iterator]();let ended=false;
     try{while(!ended){check();const pending=[];
      try{for(let i=0;i<maxPending;i++){check();const n=iterator.next();if(n.done){ended=true;break;}const item=n.value,index=submitted++,requested=fixedVector(driver.resources(item),taskCap),priority=driver.priority?.(item)??0;let ctx;
       const p=scheduler.submit({resources:requested,priority,signal:controller.signal,run:({signal,resources})=>{ctx=context(index,resources,signal);return execute(item,ctx);},cleanup:()=>driver.cleanup(item,ctx??context(index,requested,controller.signal))}).then(value=>publish(value,ctx)).catch(fail);pending.push(p);
      }}catch(e){fail(e);}await Promise.allSettled(pending);if(failed)throw primary;
     }}finally{if(!ended)try{iterator.return?.();}catch(e){fail(e);}}
    }else{
     lease=ledger.reserve(Object.fromEntries(resourceKeys.map(k=>[k,fixed[k]*lanes])),{label:'fixed-lanes'});
     if(route==='direct'){for(const item of items){check();await simple(item,submitted++);}}
     else if(boundedStrategy==='fixed-lanes'){await runFixedLanes(items,{lanes,signal:controller.signal,run:(item,index)=>{submitted++;return simple(item,index).catch(e=>{fail(e);throw e;});}});}
     else{const slots=createBudget(lanes);try{await runBounded(items,{budget:slots,concurrency:lanes,estimate:()=>1,signal:controller.signal,run:(item,{index})=>{submitted++;return simple(item,index).catch(e=>{fail(e);throw e;});}});}finally{slots.close();}}
    }
    check();
   }catch(e){fail(e);}
   finally{
    if(scheduler){if(scheduler.stats().quarantined)heldScheduler=scheduler;else try{await scheduler.close();}catch(e){heldScheduler=scheduler;fail(e);}}
    if(lease){if(quarantine.length)held=lease;else lease.release();}
    // Once commit starts it is the transaction's point of no return: a
    // concurrent abort/close waits for commit, not a rollback of published data.
    if(txLease){
     if(!failed&&!held&&!heldScheduler){try{check();await transaction.commit();txState='committed';txLease.release();}catch(e){fail(e);}}
     if(txState!=='committed'){
      if(held||heldScheduler){heldTransaction={transaction,lease:txLease};txState='rollback-deferred';}
      else try{await transaction.rollback();txLease.release();txState='rolled-back';}
      catch(e){heldTransaction={transaction,lease:txLease};txState='rollback-failed';const prior=failed?[primary,e]:[e];primary=new AggregateError(prior,'Transaction rollback failed; reservation retained');failed=true;}
     }
    }
    last={route,submitted,completed,lanes:lanes??null,quarantined:quarantine.length+(heldScheduler?.stats().quarantined??0)+(heldTransaction?1:0),ledger:route==='scheduler'?scheduler?.stats().ledger:ledger.stats(),transaction:txState,transactionLedger:transaction?ledger.stats():null};
   }
   if(last.quarantined){const err=new Error('Core cleanup unconfirmed; close must retry');throw new AggregateError([...(failed?[primary]:[]),...quarantine.map(x=>x.error),err],err.message);}
   if(failed)throw primary;return last;
  }).finally(()=>{signal?.removeEventListener('abort',abort);active=null;});
  return job.promise;
 }
 function close(){
  if(closing)return closing;closed=true;const job=active;
  closing=Promise.resolve().then(async()=>{
   if(job)await job.promise.catch(()=>{});
   const errors=[];const remaining=[];for(const entry of quarantine){try{await entry.cleanup(entry.item,entry.ctx);}catch(e){remaining.push(entry);errors.push(e);}}quarantine=remaining;
   if(held&&!quarantine.length){held.release();held=null;}
   if(heldScheduler){try{await heldScheduler.close();heldScheduler=null;}catch(e){errors.push(e);}}
   if(heldTransaction&&!held&&!heldScheduler){try{await heldTransaction.transaction.rollback();heldTransaction.lease.release();heldTransaction=null;}catch(e){errors.push(e);}}
   if(errors.length)throw new AggregateError(errors,'Core cleanup remains unconfirmed');ledger.close();
  }).finally(()=>{closing=null;});
  job?.controller.abort(Error('Core closed'));return closing;
 }
 return Object.freeze({runBatch,close,stats:()=>({active:!!active,closed,quarantined:quarantine.length+(heldScheduler?.stats().quarantined??0)+(heldTransaction?1:0),ledger:ledger.stats(),scheduler:(heldScheduler??active?.scheduler)?.stats()??null,transactionPending:!!heldTransaction,last})});
}
