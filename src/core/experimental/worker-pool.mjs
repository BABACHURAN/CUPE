// R4: fixed slots, lazy workers, no hidden queue. Use runBounded for admission.
// Factory returns a standard browser Worker or Node worker_threads Worker.
// Protocol: request {id,payload}, reply {id,ok,value} or {id,ok:false,error}.
export function createWorkerPool({size=1,factory,reuse=true}={}){
  if(!Number.isSafeInteger(size)||size<1||typeof factory!=='function')throw new TypeError('Invalid worker pool');
  const slots=Array.from({length:size},()=>({worker:null,failedWorker:null,job:null,retiring:null,invalid:false,off:[]}));
  let closed=false,nextId=0,spawned=0,retired=0,completed=0,closePromise=null;
  function listen(w,type,fn){
    if(typeof w.on==='function'){w.on(type,fn);return()=>w.off(type,fn);}
    const wrapped=type==='message'?e=>fn(e.data):fn;
    w.addEventListener(type,wrapped);return()=>w.removeEventListener(type,wrapped);
  }
  function retire(slot){
    if(slot.retiring)return slot.retiring;
    const w=slot.worker??slot.failedWorker;if(!w)return Promise.resolve();
    slot.worker=null;slot.invalid=true;
    slot.retiring=Promise.resolve().then(()=>w.terminate()).then(()=>{
      retired++;slot.failedWorker=null;
      for(const remove of slot.off)remove();slot.off=[];
    },e=>{slot.failedWorker=w;closed=true;throw e;}).finally(()=>{slot.retiring=null;});
    return slot.retiring;
  }
  function spawn(slot){
    const w=factory();slot.worker=w;slot.invalid=false;spawned++;
    const fault=e=>{
      if(slot.worker!==w)return;
      slot.invalid=true; // A fault after a valid reply still invalidates this worker.
      if(slot.job)void slot.job.finish(false,e,true);
      else void retire(slot).catch(()=>{});
    };
    slot.off.push(listen(w,'message',msg=>{
      const job=slot.job;if(slot.worker!==w||!job||msg?.id!==job.id)return;
      if(msg.ok===true)void job.finish(true,msg.value);
      else void job.finish(false,new Error(String(msg.error??'Worker task failed')),true);
    }));
    for(const type of ['error','messageerror'])slot.off.push(listen(w,type,e=>fault(e instanceof Error?e:new Error(type))));
    if(typeof w.on==='function')slot.off.push(listen(w,'exit',code=>fault(new Error(`Worker exited: ${code}`))));
    return w;
  }
  return {
    async run(payload,{signal,transfer=[],timeoutMs=0}={}){
      if(closed)throw new Error('Worker pool closed');
      if(signal?.aborted)throw signal.reason??new Error('Aborted');
      if(!Number.isFinite(timeoutMs)||timeoutMs<0||timeoutMs>2147483647)throw new RangeError('Invalid timeout');
      const slot=slots.find(s=>!s.job&&!s.retiring);if(!slot)throw new Error('Worker pool busy: use bounded admission');
      const id=++nextId;
      return new Promise((resolve,reject)=>{
        let settled=false,timer,done;
        const abort=()=>void finish(false,signal.reason??new Error('Aborted'),true);
        function finish(ok,value,discard=false){
          if(settled)return done;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);
          done=Promise.resolve().then(async()=>{
            try{if(discard||slot.invalid||!reuse||closed)await retire(slot);}catch(e){value=ok?e:new AggregateError([value,e],`Worker failure and termination failure: ${String(e?.message??e)}`);ok=false;}
            slot.job=null;
            if(ok){completed++;resolve(value);}else reject(value);
          });return done;
        }
        slot.job={id,finish};
        try{
          const w=slot.worker??spawn(slot);
          signal?.addEventListener('abort',abort,{once:true});
          if(signal?.aborted){abort();return;}
          if(timeoutMs>0)timer=setTimeout(()=>void finish(false,new Error('Worker timeout'),true),timeoutMs);
          w.postMessage({id,payload},transfer);
        }catch(e){void finish(false,e,true);}
      });
    },
    close(){
      closed=true;if(closePromise)return closePromise;
      // Drain every slot even if a different worker fails to terminate.
      closePromise=Promise.allSettled(slots.map(async s=>{
        if(s.job)await s.job.finish(false,new Error('Worker pool closed'),true);
        await retire(s);
      })).then(results=>{const errors=results.filter(r=>r.status==='rejected').map(r=>r.reason);if(errors.length)throw new AggregateError(errors,'Worker pool close failed');}).finally(()=>{closePromise=null;});
      return closePromise;
    },
    stats(){return {size,spawned,retired,completed,busy:slots.filter(s=>s.job||s.retiring).length,live:slots.filter(s=>s.worker||s.failedWorker||s.retiring).length,closed};}
  };
}
