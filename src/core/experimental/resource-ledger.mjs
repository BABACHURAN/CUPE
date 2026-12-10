// C22: atomic, multidimensional resource admission. Reservations are estimates,
// not physical RAM, CPU utilization or OS quotas. Release only after ownership
// ends; close refuses outstanding reservations instead of inventing cleanup.
export const resourceKeys=Object.freeze(['memoryBytes','tempBytes','workerSlots','cpuSlots']);
const keys=resourceKeys,zero=()=>Object.fromEntries(keys.map(k=>[k,0]));
function vector(input,required=false){
 if(!input||typeof input!=='object'||Array.isArray(input))throw TypeError('Resource vector required');
 const out=zero();
 for(const k of Reflect.ownKeys(input)){
  if(!keys.includes(k))throw TypeError('Unknown resource dimension');
  const n=input[k];if(!Number.isSafeInteger(n)||n<0)throw RangeError('Invalid resource quantity: '+k);
  out[k]=n;
 }
 if(required&&keys.some(k=>!Object.hasOwn(input,k)))throw TypeError('All capacity dimensions required');
 return out;
}
export function createResourceLedger(capacityInput){
 const capacity=vector(capacityInput,true),used=zero(),peak=zero(),live=new Map();
 let serial=0,closed=false,reservations=0,rejections=0,resizes=0,releases=0;
 const snapshot=()=>Object.freeze({...used});
 const assertOpen=()=>{if(closed)throw Error('Resource ledger closed');};
 function fits(old,next){return keys.every(k=>next[k]<=capacity[k]-(used[k]-old[k]));}
 function apply(old,next){for(const k of keys){used[k]=used[k]-old[k]+next[k];peak[k]=Math.max(peak[k],used[k]);}}
 function reserve(input,{label='task'}={}){
  assertOpen();const next=vector(input);
  if(typeof label!=='string'||!label.length||label.length>80)throw TypeError('Invalid resource label');
  if(!keys.some(k=>next[k]>0))throw RangeError('Empty resource reservation');
  if(!fits(zero(),next)){rejections++;throw RangeError('Resource capacity exceeded');}
  if(serial===Number.MAX_SAFE_INTEGER)throw Error('Resource identifier exhausted');
  const id=++serial;let owned=next,active=true;
  apply(zero(),owned);live.set(id,{label,amount:owned});reservations++;
  return Object.freeze({id,label,get active(){return active;},get resources(){return Object.freeze({...owned});},
   resize(input){assertOpen();if(!active)throw Error('Resource lease released');const next=vector(input);if(!keys.some(k=>next[k]>0))throw RangeError('Use release for empty reservation');if(!fits(owned,next)){rejections++;throw RangeError('Resource capacity exceeded');}apply(owned,next);owned=next;live.set(id,{label,amount:owned});resizes++;},
   release(){if(!active)return false;apply(owned,zero());live.delete(id);owned=zero();active=false;releases++;return true;}
  });
 }
 return Object.freeze({reserve,
  canReserve(input){assertOpen();return fits(zero(),vector(input));},
  close(){if(live.size)throw Error('Outstanding resource leases: '+live.size);closed=true;},
  stats(){return {capacity:{...capacity},used:{...used},available:Object.fromEntries(keys.map(k=>[k,capacity[k]-used[k]])),peak:{...peak},outstanding:live.size,closed,reservations,rejections,resizes,releases};},
  outstanding(){return [...live].map(([id,r])=>({id,label:r.label,resources:{...r.amount}}));},
  get used(){return snapshot();}
 });
}
// Adapter for existing Core APIs which accept {capacity,used,available,reserve}.
// A fixed parent lease partitions the ledger. Internal reservations cannot
// outlive that partition: close rejects until every child allocation is freed.
export function createMemoryPartition(ledger,capacity,{label='memory-partition'}={}){
 if(!Number.isSafeInteger(capacity)||capacity<1)throw RangeError('Invalid partition capacity');
 const parent=ledger.reserve({memoryBytes:capacity},{label});let used=0,peak=0,closed=false;
 const live=new Set();
 return Object.freeze({get capacity(){return capacity;},get used(){return used;},get available(){return capacity-used;},get peak(){return peak;},get outstanding(){return live.size;},
  reserve(bytes){if(closed)throw Error('Partition closed');if(!Number.isSafeInteger(bytes)||bytes<0||bytes>capacity-used)throw RangeError('Memory partition exceeded');used+=bytes;peak=Math.max(peak,used);const lease=Object.freeze({bytes,release(){if(live.delete(lease))used-=bytes;}});live.add(lease);return lease;},
  close(){if(live.size)throw Error('Outstanding partition leases');if(!closed){parent.release();closed=true;}return 0;}
 });
}
