// R3: all owned backing stores, including cached ones, retain a budget lease.
// Scratch contents are zeroed on return. Never transfer or retain a borrowed view.
export function createBufferPool({budget,maxCachedBytes=8*1024*1024,maxPooledBytes=2*1024*1024}={}) {
  for(const n of [maxCachedBytes,maxPooledBytes])if(!Number.isSafeInteger(n)||n<0)throw new RangeError('Invalid pool limit');
  if(!budget)throw new TypeError('Budget required');
  const idle=[],live=new Set();let cached=0,closed=false,allocations=0,hits=0,evictions=0;
  function discard(entry){entry.lease.release();entry.buffer=null;}
  function evict(){const entry=idle.shift();if(!entry)return false;cached-=entry.size;discard(entry);evictions++;return true;}
  return {
    acquire(bytes){
      if(closed)throw new Error('Pool closed');
      if(!Number.isSafeInteger(bytes)||bytes<1)throw new RangeError('Invalid buffer size');
      const rounded=2**Math.ceil(Math.log2(bytes));
      const size=rounded<=maxPooledBytes&&rounded<=budget.capacity?rounded:bytes;
      let entry;const i=idle.findIndex(e=>e.size===size);
      if(i>=0){entry=idle.splice(i,1)[0];cached-=size;hits++;}
      else{
        while(size>budget.available&&evict()){}
        const lease=budget.reserve(size);
        try{entry={size,lease,buffer:new ArrayBuffer(size)};allocations++;}catch(e){lease.release();throw e;}
      }
      live.add(entry);let released=false;
      return Object.freeze({view:new Uint8Array(entry.buffer,0,bytes),capacity:size,release(){
        if(released)return;released=true;live.delete(entry);
        // A detached buffer cannot be reused. Callers must not transfer pooled scratch.
        if(entry.buffer.byteLength!==size||closed||size>maxPooledBytes||size>maxCachedBytes){discard(entry);return;}
        new Uint8Array(entry.buffer).fill(0);
        while(cached+size>maxCachedBytes&&evict()){}
        idle.push(entry);cached+=size;
      }});
    },
    trim(){while(evict()){}},
    close(){closed=true;while(evict()){};return live.size;},
    stats(){return {allocations,hits,evictions,cachedBytes:cached,borrowed:live.size,closed};}
  };
}
