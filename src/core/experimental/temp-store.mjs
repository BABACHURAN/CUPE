// R5: job-scoped binary staging. Only one operation in flight; no hidden queue.
// Source/sink own their buffers; scratch and retained memory are tracked leases.
export function createTempStore({budget, backend, maxBytes=64*1024*1024, chunkBytes=256*1024, maxFiles=1024, maxChunks=16384}) {
  for(const n of [maxBytes,chunkBytes,maxFiles,maxChunks]) if(!Number.isSafeInteger(n)||n<1) throw new RangeError('Invalid storage limit');
  if(!budget||!backend) throw new TypeError('Budget and backend required');
  const files=new Map(); let used=0,peak=0,chunks=0,peakChunks=0,busy=false,closed=false,poisoned=false;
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
      let writer,size=0,count=0;const leases=[];let started=false,writerClosed=false;
      try{
        started=true;writer=await backend.open(name);
        for await(const chunk of source){
          check(signal);
          if(!(chunk instanceof Uint8Array)||chunk.byteLength>chunkBytes)throw new RangeError('Invalid chunk');
          const n=chunk.byteLength;if(!n)continue;
          if(n>maxBytes-used-size)throw new RangeError('Storage quota exceeded');
          if(count>=maxChunks-chunks)throw new RangeError('Storage chunk limit exceeded');
          const lease=budget.reserve(n);
          // A backend can copy part or all of the chunk and then throw. Keep
          // the full attempted reservation until deletion is confirmed.
          size+=n;count++;peak=Math.max(peak,used+size);peakChunks=Math.max(peakChunks,chunks+count);
          if(backend.retainsMemory)leases.push(lease);
          try{await writer.write(chunk);}finally{if(!backend.retainsMemory)lease.release();}
        }
        check(signal);await writer.close();writerClosed=true;check(signal);
        files.set(name,{size,leases,count});used+=size;chunks+=count;return size;
      }catch(e){
        try{if(!writerClosed)await writer?.abort();}catch(cleanup){poisoned=true;files.set(name,{size,leases,count,pendingWriter:writer});used+=size;chunks+=count;throw new AggregateError([e,cleanup],'Staging writer abort failed; reservation retained');}
        try{if(started)await backend.remove(name);for(const l of leases)l.release();}
        catch(cleanup){poisoned=true;files.set(name,{size,leases,count});used+=size;chunks+=count;throw new AggregateError([e,cleanup],'Staging cleanup failed');}
        throw e;
      }
    });},
    async read(name,sink,{signal}={}){return exclusive(async()=>{
      nameCheck(name);check(signal);const file=files.get(name);if(!file)throw new Error('Unknown temporary file');
      for(let offset=0;offset<file.size;offset+=chunkBytes){
        check(signal);const n=Math.min(chunkBytes,file.size-offset),lease=budget.reserve(n);
        try{const chunk=await backend.read(name,offset,n);if(!(chunk instanceof Uint8Array)||chunk.byteLength!==n)throw new Error('Invalid or short read');check(signal);await sink(chunk);check(signal);}finally{lease.release();}
      }
    });},
    async remove(name){return exclusive(async()=>{
      nameCheck(name);const file=files.get(name);if(!file)return false;
      try{await backend.remove(name);}catch(e){poisoned=true;throw e;}for(const l of file.leases)l.release();files.delete(name);used-=file.size;chunks-=file.count;return true;
    });},
    async close(){return exclusive(async()=>{
      closed=true;for(const f of files.values())if(f.pendingWriter){await f.pendingWriter.abort();f.pendingWriter=null;}await backend.close();for(const f of files.values())for(const l of f.leases)l.release();files.clear();used=0;chunks=0;
    },true);},
    stats(){return {mode:backend.mode,bytes:used,peakBytes:peak,chunkCount:chunks,peakChunks,maxChunks,files:files.size,busy,closed,poisoned};}
  };
}
export function memoryBackend(){
  const files=new Map();return {mode:'memory',retainsMemory:true,
    async open(name){const file={chunks:[],size:0};files.set(name,file);return {async write(c){if(c.length){file.chunks.push({start:file.size,data:new Uint8Array(c)});file.size+=c.length;}},async close(){},async abort(){}};},
    async read(name,offset,n){
      const file=files.get(name);if(!file)throw new Error('Unknown temporary file');
      if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(n)||n<0)throw new RangeError('Invalid read range');
      const length=Math.min(n,Math.max(0,file.size-offset)),out=new Uint8Array(length);
      if(!length)return out;
      // Binary-search the first intersecting chunk, then copy only touched chunks.
      const list=file.chunks;let lo=0,hi=list.length;
      while(lo<hi){const mid=Math.floor((lo+hi)/2),e=list[mid];if(e.start+e.data.length<=offset)lo=mid+1;else hi=mid;}
      let at=0;for(let i=lo;i<list.length&&at<length;i++){const {start,data}=list[i],from=Math.max(0,offset-start),to=Math.min(data.length,offset+length-start);if(to>from){out.set(data.subarray(from,to),at);at+=to-from;}}
      return out.subarray(0,at);
    },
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
