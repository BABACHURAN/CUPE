// C27.1: fixed resources have already been reserved for every lane by the facade.
// Single iterator, no queue and no per-item memory reservation. Drain before return.
export async function runFixedLanes(items,{lanes,signal,run}){
 if(!Number.isSafeInteger(lanes)||lanes<1||typeof run!=='function')throw TypeError('Invalid fixed lanes');
 const iterator=items[Symbol.iterator]();let ended=false,failed=false,error,index=0;
 const fail=e=>{if(!failed){failed=true;error=e;}};
 async function lane(){try{while(!failed&&!ended){signal?.throwIfAborted();const next=iterator.next();if(next.done){ended=true;return;}const i=index++;await run(next.value,i);}}catch(e){fail(e);}}
 try{await Promise.all(Array.from({length:lanes},()=>lane()));}
 finally{if(!ended)try{iterator.return?.();}catch(e){fail(e);}}
 if(failed)throw error;signal?.throwIfAborted();
}
