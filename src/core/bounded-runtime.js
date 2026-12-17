// Experimental R1/R2. Tracked reservations only; not a physical RAM cap.
// Each estimate must cover task input, scratch, output and sink lifetime.
// Caller owns budget and retained outputs. Cooperative cancellation; no worker termination yet.
export function createBudget(capacity) {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError("Invalid capacity");
  let used=0, peak=0, closed=false;
  const leases=new Set();
  return {
    get capacity(){return capacity;},
    get used(){return used;},
    get peak(){return peak;},
    get available(){return capacity-used;},
    get outstanding(){return leases.size;},
    reserve(bytes){
      if(closed) throw new Error("Budget closed");
      if(!Number.isSafeInteger(bytes)||bytes<0||bytes>capacity-used) throw new RangeError("Memory budget exceeded");
      used+=bytes; peak=Math.max(peak,used);
      const lease=Object.freeze({bytes,release(){if(leases.delete(lease)) used-=bytes;}});
      leases.add(lease); return lease;
    },
    close(){closed=true;const leaked=leases.size;for(const lease of leases) lease.release();return leaked;}
  };
}

export async function runBounded(items,{budget,concurrency=1,estimate,run,onResult=async()=>{},signal}){
  if(!Number.isSafeInteger(concurrency)||concurrency<1) throw new RangeError("Invalid concurrency");
  const check=()=>{if(signal?.aborted) throw signal.reason ?? new Error("Aborted");};
  const active=new Set();
  let submitted=0, completed=0, maxActive=0, failure, failed=false, ended=false;
  const fail=e=>{if(!failed){failed=true;failure=e;}};
  const iterator=items[Symbol.iterator]();
  try {
    while(true){
      check();if(failed) throw failure;
      if(active.size>=concurrency){await Promise.race(active);continue;}
      const next=iterator.next();if(next.done){ended=true;break;}
      const item=next.value, bytes=estimate(item);
      if(!Number.isSafeInteger(bytes)||bytes<0||bytes>budget.capacity)throw new RangeError("Task exceeds budget");
      while(bytes>budget.available){
        check();if(failed)throw failure;
        if(!active.size)throw new RangeError("Insufficient available budget");
        await Promise.race(active);
      }
      check();if(failed)throw failure;
      const lease=budget.reserve(bytes), index=submitted++;
      let task;
      task=Promise.resolve().then(async()=>{
        check();const result=await run(item,{signal,reservedBytes:bytes,index});
        check();await onResult(result,{index,signal});completed++;
      }).catch(fail).finally(()=>{lease.release();active.delete(task);});
      active.add(task);maxActive=Math.max(maxActive,active.size);
    }
  }catch(e){fail(e);}
  finally{
    if(!ended){try{iterator.return?.();}catch(e){fail(e);}}
    await Promise.all(active);
  }
  if(failed)throw failure;check();
  return {submitted,completed,maxActive,peakTrackedBytes:budget.peak};
}
