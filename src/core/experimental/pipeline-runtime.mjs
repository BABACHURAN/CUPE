import {createBudget,runBounded} from './bounded-runtime.mjs';
import {createBufferPool} from './buffer-pool.mjs';
import {createWorkerPool} from './worker-pool.mjs';
import {createTempStore} from './temp-store.mjs';
import {deliverOutput} from './artifact-stream.mjs';

// R6: one job at a time; sequential staging (R5 is exclusive). Resources
// are job-scoped, not global. Driver estimates exclude fixed scratch/storage
// partitions; include all other live input, output and worker allocations.
// Driver/sink are trusted cooperative adapters, not a memory sandbox.
export function createPipelineRuntime({budgetBytes,scratchBytes,storageBytes,chunkBytes=256*1024,
  maxStageBytes=64*1024*1024,backendFactory,workerFactory,reuse=true,staging='always'}={}) {
  for(const n of [budgetBytes,scratchBytes,storageBytes,chunkBytes,maxStageBytes])
    if(!Number.isSafeInteger(n)||n<1)throw new RangeError('Invalid pipeline limit');
  if(scratchBytes>=budgetBytes||storageBytes>=budgetBytes-scratchBytes||chunkBytes>storageBytes)
    throw new RangeError('Invalid partitions');
  if(!['always','direct'].includes(staging))throw RangeError('Invalid staging policy');
  if((staging==='always'&&typeof backendFactory!=='function')||typeof workerFactory!=='function')throw new TypeError('Factories required');
  let active=false,poisoned=false;
  const taskCapacity=budgetBytes-scratchBytes-storageBytes;
  return {async runJob({items,driver,sink,signal}={}){
    if(active||poisoned)throw new Error('Runtime busy or poisoned');
    for(const [object,methods] of [[driver,['estimate','process']],[sink,['write','commit','rollback']]])
      if(!object||methods.some(m=>typeof object[m]!=='function'))throw new TypeError('Invalid driver or transactional sink');
    signal?.throwIfAborted();active=true;
    const root=createBudget(budgetBytes),scratchBudget=createBudget(scratchBytes),storageBudget=createBudget(storageBytes);
    const scratchLease=root.reserve(scratchBytes),storageLease=root.reserve(storageBytes);
    let pool,workers,backend,store,schedule,outputBytes=0,primary,failed=false;
    const cleanupErrors=[];
    const check=()=>signal?.throwIfAborted();
    try {
      pool=createBufferPool({budget:scratchBudget,maxCachedBytes:reuse?scratchBytes:0,maxPooledBytes:scratchBytes});
      workers=createWorkerPool({factory:workerFactory,size:1,reuse});
      if(staging==='always'){backend=await backendFactory();
      store=createTempStore({budget:storageBudget,backend,maxBytes:maxStageBytes,chunkBytes});}
      check();
      schedule=await runBounded(items,{budget:root,concurrency:1,signal,
        estimate(item){const n=driver.estimate(item);if(!Number.isSafeInteger(n)||n<1||n>taskCapacity)throw new RangeError('Task exceeds pipeline partition');return n;},
        async run(item,{index,reservedBytes}){
          const ctx={index,signal,check,reservedBytes,pool,worker:(payload,opts={})=>workers.run(payload,{...opts,signal})};
          check();const output=await driver.process(item,ctx);check();
          const name=`item-${index}.bin`;
          let source,verifier,limit=maxStageBytes;
          if(output instanceof Uint8Array){
            if(output.byteLength>reservedBytes||output.byteLength>limit)throw new RangeError('Invalid or oversized driver output');
            if(await driver.verify(item,output,ctx)!==true)throw new Error('Driver verification failed');check();
            source=(function*(){for(let i=0;i<output.length;i+=chunkBytes)yield output.subarray(i,i+chunkBytes);})();
            verifier={update(){},finish(){return true;}};
          }else{
            if(!output||typeof output[Symbol.asyncIterator]!=='function'||typeof driver.streamVerifier!=='function')throw TypeError('Stream and verifier required');
            source=output;verifier=await driver.streamVerifier(item,ctx);
          }
          const bytes=await deliverOutput({source,limit,chunkBytes,signal,verifier,store,name,sink:chunk=>sink.write(chunk,{index,signal})});
          outputBytes+=bytes;return bytes;
        }
      });
    }catch(e){failed=true;primary=e;}
    // Always drain/close before publishing the transaction. Preserve cleanup errors.
    async function clean(fn){try{await fn();}catch(e){cleanupErrors.push(e);}}
    await clean(async()=>{if(workers){await workers.close();if(workers.stats().live)throw new Error('Live workers remain');}});
    await clean(async()=>{if(pool&&pool.close()!==0)throw new Error('Borrowed scratch remains');if(scratchBudget.used)throw new Error('Scratch leases remain');scratchLease.release();});
    await clean(async()=>{if(store)await store.close();else if(backend)await backend.close();if(storageBudget.used)throw new Error('Storage leases remain');storageLease.release();});
    if(root.used)cleanupErrors.push(new Error('Root reservations remain'));
    const telemetry={schedule,outputBytes,peakReservedBytes:root.peak,taskCapacity,
      scratchPeakBytes:scratchBudget.peak,storagePeakBytes:storageBudget.peak,
      pool:pool?.stats(),workers:workers?.stats(),storage:store?.stats(),remainingReservedBytes:root.used};
    if(cleanupErrors.length)poisoned=true;
    try{
      if(!failed&&!cleanupErrors.length){try{check();await sink.commit();return telemetry;}catch(e){failed=true;primary=e;}}
      try{await sink.rollback();}catch(e){cleanupErrors.push(e);poisoned=true;}
      if(cleanupErrors.length)throw new AggregateError(failed?[primary,...cleanupErrors]:cleanupErrors,'Pipeline cleanup or rollback failed');
      throw primary;
    }finally{active=false;}
  },stats(){return {active,poisoned,taskCapacity};}};
}
