// R5: job-scoped binary staging. Only one operation in flight; no hidden queue.
// Source/sink own their buffers; scratch and retained memory are tracked leases.
export function createTempStore({budget, backend, maxBytes=64*1024*1024, chunkBytes=256*1024, maxFiles=1024}) {
  for(const n of [maxBytes,chunkBytes,maxFiles]) if(!Number.isSafeInteger(n)||n<1) throw new RangeError('Invalid storage limit');
  if(!budget||!backend) throw new TypeError('Budget and backend required');
  const files=new Map(); let used=0,peak=0,busy=false,closed=false,poisoned=false;
  const check=s=>{if(s?.aborted)throw s.reason??new Error('Aborted');};
  const nameCheck=n=>{if(typeof n!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(n))throw new Error('Invalid temporary name');};
  async function exclusive(fn,cleanup=false){
    if(busy)throw new Error('Storage busy');
    if(!cleanup&&(closed||poisoned))throw new Error('Storage closed or poisoned');
    busy=true;try{return await fn();}finally{busy=false;}
  }
  return {
    async put(name,source,{signal}={}){return exclusive(async()=>{
      nameCheck(name);check(signal);
      if(files.has(name)||files.size>=maxFiles)throw new Error('Duplicate name or file limit');
      let writer,size=0;const leases=[];let started=false;
      try{
        started=true;writer=await backend.open(name);
        for await(const chunk of source){
          check(signal);
          if(!(chunk instanceof Uint8Array)||chunk.byteLength>chunkBytes)throw new RangeError('Invalid chunk');
          const n=chunk.byteLength;if(!n)continue;
          if(n>maxBytes-used-size)throw new RangeError('Storage quota exceeded');
          const lease=budget.reserve(n);
          try{await writer.write(chunk);if(backend.retainsMemory)leases.push(lease);else lease.release();}catch(e){lease.release();throw e;}
          size+=n;peak=Math.max(peak,used+size);
        }
        check(signal);await writer.close();check(signal);
        files.set(name,{size,leases});used+=size;return size;
      }catch(e){
        try{await writer?.abort();}catch{}
        try{if(started)await backend.remove(name);for(const l of leases)l.release();}
        catch(cleanup){poisoned=true;files.set(name,{size,leases});used+=size;throw new AggregateError([e,cleanup],'Staging cleanup failed');}
        throw e;
      }
    });},
    async read(name,sink,{signal}={}){return exclusive(async()=>{
      nameCheck(name);check(signal);const file=files.get(name);if(!file)throw new Error('Unknown temporary file');
      for(let offset=0;offset<file.size;offset+=chunkBytes){
        check(signal);const n=Math.min(chunkBytes,file.size-offset),lease=budget.reserve(n);
        try{const chunk=await backend.read(name,offset,n);if(chunk.byteLength!==n)throw new Error('Short read');check(signal);await sink(chunk);check(signal);}finally{lease.release();}
      }
    });},
    async remove(name){return exclusive(async()=>{
      nameCheck(name);const file=files.get(name);if(!file)return false;
      await backend.remove(name);for(const l of file.leases)l.release();files.delete(name);used-=file.size;return true;
    });},
    async close(){return exclusive(async()=>{
      closed=true;await backend.close();for(const f of files.values())for(const l of f.leases)l.release();files.clear();used=0;
    },true);},
    stats(){return {mode:backend.mode,bytes:used,peakBytes:peak,files:files.size,busy,closed,poisoned};}
  };
}
export function memoryBackend(){
  const files=new Map();return {mode:'memory',retainsMemory:true,
    async open(name){const chunks=[];files.set(name,chunks);return {async write(c){chunks.push(c.slice());},async close(){},async abort(){}};},
    async read(name,offset,n){const out=new Uint8Array(n);let pos=0,at=0;for(const c of files.get(name)){const start=Math.max(0,offset-pos),end=Math.min(c.length,offset+n-pos);if(end>start){out.set(c.subarray(start,end),at);at+=end-start;}pos+=c.length;if(at===n)break;}return out.subarray(0,at);},
    async remove(name){files.delete(name);},async close(){files.clear();}
  };
}
export async function opfsBackend({root}={}){
  root??=await navigator.storage.getDirectory();
  const name='cupe-job-'+crypto.randomUUID(),dir=await root.getDirectoryHandle(name,{create:true});let removed=false;
  return {mode:'opfs',retainsMemory:false,
    async open(n){const h=await dir.getFileHandle(n,{create:true}),w=await h.createWritable();return {write:c=>w.write(c),close:()=>w.close(),abort:()=>w.abort()};},
    async read(n,offset,len){const h=await dir.getFileHandle(n),f=await h.getFile();return new Uint8Array(await f.slice(offset,offset+len).arrayBuffer());},
    async remove(n){try{await dir.removeEntry(n);}catch(e){if(e.name!=='NotFoundError')throw e;}},
    async close(){if(!removed){await root.removeEntry(name,{recursive:true});removed=true;}}
  };
}
