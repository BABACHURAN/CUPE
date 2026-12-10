// C18: bounded chunk handoff. Consumers must not retain borrowed views.
export function allocateOwned(budget,bytes){
 const lease=budget.reserve(bytes);let view;
 try{view=new Uint8Array(bytes);}catch(e){lease.release();throw e;}
 return {get view(){if(!view)throw Error('Released buffer');return view;},release(){if(view){view=null;lease.release();}}};
}
export async function deliverOutput({source,limit,chunkBytes,signal,verifier,store,name,sink}){
 if(!Number.isSafeInteger(limit)||limit<0||!Number.isSafeInteger(chunkBytes)||chunkBytes<1)throw RangeError('Invalid output limit');
 if(typeof sink!=='function'||!verifier||typeof verifier.update!=='function'||typeof verifier.finish!=='function')throw TypeError('Verifier and sink required');
 let bytes=0,staged=false;
 const check=()=>signal?.throwIfAborted();
 async function* checked(){
  for await(const chunk of source){check();if(!(chunk instanceof Uint8Array)||chunk.byteLength>chunkBytes||chunk.byteLength>limit-bytes)throw RangeError('Output chunk or limit exceeded');if(!chunk.byteLength)continue;bytes+=chunk.byteLength;await verifier.update(chunk);check();yield chunk;}
  check();if(await verifier.finish(bytes)!==true)throw Error('Stream verification failed');check();
 }
 let failed=false,primary;
 try{
  if(store){await store.put(name,checked(),{signal});staged=true;await store.read(name,sink,{signal});}
  else for await(const chunk of checked()){await sink(chunk);check();}
 }catch(e){failed=true;primary=e;}
 if(staged){try{await store.remove(name);}catch(cleanup){if(failed)throw new AggregateError([primary,cleanup],'Output delivery and cleanup failed');throw cleanup;}}
 if(failed)throw primary;
 return bytes;
}
// Candidate selection is format-neutral. Caller retains route dependencies separately.
// Only independently verified candidates are eligible; equal sizes keep first winner.
export function createCandidateVault({store}){
 let best=null,busy=false,closed=false,poisoned=false,serial=0;
 async function exclusive(fn,cleanup=false){if(busy||(!cleanup&&(closed||poisoned)))throw Error('Candidate vault unavailable');busy=true;try{return await fn();}finally{busy=false;}}
 return {
  offer(source,{verify,signal,label}={}){return exclusive(async()=>{
   if(typeof verify!=='function')throw TypeError('Candidate verifier required');
   const name='candidate-'+(++serial);let staged=false;
   try{
    const size=await store.put(name,source,{signal});staged=true;
    const ok=await verify({size,read:sink=>store.read(name,sink,{signal})});signal?.throwIfAborted();
    if(ok!==true||best&&size>=best.size){await store.remove(name);staged=false;return false;}
    if(best)await store.remove(best.name);
    best={name,size,label};staged=false;return true;
   }catch(e){if(staged)try{await store.remove(name);}catch(cleanup){poisoned=true;throw new AggregateError([e,cleanup],'Candidate cleanup failed');}if(store.stats().poisoned)poisoned=true;throw e;}
  });},
  read(sink,{signal}={}){return exclusive(async()=>{if(!best)throw Error('No verified candidate');await store.read(best.name,sink,{signal});});},
  best(){return best?{size:best.size,label:best.label}:null;},
  close(){return exclusive(async()=>{closed=true;await store.close();best=null;},true);},
  stats(){return {busy,closed,poisoned,storage:store.stats()};}
 };
}
