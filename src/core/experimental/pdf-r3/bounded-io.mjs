// R3 experimental primitives. No PDF parsing or production wiring. Budget is logical only.
// Source must be a trusted Blob/File-like adapter. Returned buffers are owned by caller; retention is outside this reader's accounting.
export function createRangeReader(source,{maxReadBytes=4*1048576,maxTotalBytes=128*1048576,maxCalls=4096,signal}={}){
 if(!source||!Number.isSafeInteger(source.size)||source.size<0||typeof source.slice!=="function"||![maxReadBytes,maxTotalBytes,maxCalls].every(v=>Number.isSafeInteger(v)&&v>0))throw TypeError("Invalid source or limits");
 const size=source.size;
 let requestedBytes=0,calls=0,busy=false,closed=false,peakRequestBytes=0;
 return Object.freeze({
  size,
  async read(offset,length){
   if(closed)throw Error("Reader closed");signal?.throwIfAborted();
   if(busy)throw Error("Concurrent reads forbidden");
   if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<1||offset>size||length>size-offset||length>maxReadBytes)throw RangeError("Invalid range");
   if(calls>=maxCalls||length>maxTotalBytes-requestedBytes)throw RangeError("Read budget exceeded");
   busy=true;calls++;requestedBytes+=length;peakRequestBytes=Math.max(peakRequestBytes,length);
   try{const bytes=await source.slice(offset,offset+length).arrayBuffer();signal?.throwIfAborted();if(closed)throw Error("Reader closed");if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==length)throw Error("Invalid or short read");return new Uint8Array(bytes)}
   finally{busy=false}
  },
  close(){closed=true},
  stats(){return {requestedBytes,calls,peakRequestBytes,busy,closed,physicalRamMeasured:false}}
 });
}
export function planPageGroups(pages,{maxPages=32,maxEstimatedBytes=16*1048576,maxGroups=500,maxInputPages=5000,maxTotalResources=100000}={}){
 if(![maxPages,maxEstimatedBytes,maxGroups,maxInputPages,maxTotalResources].every(v=>Number.isSafeInteger(v)&&v>0)||!Array.isArray(pages)||pages.length<1||pages.length>maxInputPages)throw RangeError("Invalid plan limits");
 const groups=[],sizes=new Map();let start=0,bytes=0,used=new Set(),visits=0;
 const flush=end=>{if(groups.length>=maxGroups)throw RangeError("Group limit");groups.push({startPage:start+1,endPage:end,estimatedBytes:bytes,resourceCount:used.size});start=end;bytes=0;used=new Set()};
 for(let i=0;i<pages.length;i++){
  const page=pages[i];if(!page||page.page!==i+1||!Number.isSafeInteger(page.overheadBytes)||page.overheadBytes<1||!Array.isArray(page.resources))throw Error("Unverified page estimate");
  if(page.resources.length>maxTotalResources-visits)throw RangeError("Resource limit");visits+=page.resources.length;
  const resources=new Map();
  for(const r of page.resources){
   if(!r||typeof r.id!=="string"||!r.id.length||r.id.length>128||!Number.isSafeInteger(r.bytes)||r.bytes<1)throw Error("Unverified resource estimate");
   if(sizes.has(r.id)&&sizes.get(r.id)!==r.bytes)throw Error("Inconsistent shared resource estimate");
   sizes.set(r.id,r.bytes);resources.set(r.id,r.bytes);
  }
  const addCost=()=>{let n=page.overheadBytes;for(const [id,b] of resources)if(!used.has(id)){if(b>maxEstimatedBytes-n)return Infinity;n+=b}return n};
  let cost=addCost();
  if(i>start&&(i-start>=maxPages||cost>maxEstimatedBytes-bytes)){flush(i);cost=addCost()}
  if(cost>maxEstimatedBytes-bytes)throw RangeError("Single page exceeds estimate limit");
  bytes+=cost;for(const id of resources.keys())used.add(id);
 }
 flush(pages.length);
 return {groups,pageCount:pages.length,maxEstimatedBytes,scope:"planning only; not a PDF split or physical memory guarantee"};
}
export async function testR3(){
 const checks=[],assert=(v,m)=>{if(!v)throw Error(m)};
 async function test(n,fn){await fn();checks.push(n)}
 async function rejects(fn,pattern){let e;try{await fn()}catch(err){e=err}assert(e&&pattern.test(String(e)), "expected rejection "+pattern)}
 const makeSource=(size=8)=>({size,slice(start,end){return {async arrayBuffer(){return Uint8Array.from({length:end-start},(_,i)=>(start+i)%256).buffer}}}});
 const source=makeSource();
 const cancellation=()=>{let aborted=false;return {signal:{throwIfAborted(){if(aborted)throw Error("Aborted")}},abort(){aborted=true}}};
 await test("exact ranges",async()=>{const r=createRangeReader(source);assert(String(await r.read(2,3))==="2,3,4","bad range")});
 await test("invalid ranges",async()=>{const r=createRangeReader(source);for(const [o,n] of [[-1,1],[0,0],[7,2],[0,9],[NaN,1],[0,1.1],[Number.MAX_SAFE_INTEGER,1]])await rejects(()=>r.read(o,n),/range/i);assert(r.stats().calls===0,"charged invalid range")});
 await test("read cap",async()=>{const r=createRangeReader(source,{maxReadBytes:2});await rejects(()=>r.read(0,3),/range/i)});
 await test("cumulative cap",async()=>{const r=createRangeReader(source,{maxTotalBytes:4});await r.read(0,3);await rejects(()=>r.read(3,2),/budget/i)});
 await test("call cap",async()=>{const r=createRangeReader(source,{maxCalls:1});await r.read(0,1);await rejects(()=>r.read(1,1),/budget/i)});
 await test("concurrent read rejected",async()=>{const r=createRangeReader(source);const p=r.read(0,2);await rejects(()=>r.read(2,2),/concurrent/i);await p;assert(!r.stats().busy,"busy leak")});
 await test("cancel before read",async()=>{const c=cancellation();c.abort();const r=createRangeReader(source,{signal:c.signal});await rejects(()=>r.read(0,1),/abort/i)});
 await test("cancel during read",async()=>{const c=cancellation(),r=createRangeReader(source,{signal:c.signal});const p=r.read(0,2);c.abort();await rejects(()=>p,/abort/i);assert(!r.stats().busy,"busy leak")});
 await test("close during read",async()=>{const r=createRangeReader(source);const p=r.read(0,2);r.close();await rejects(()=>p,/closed/i);await rejects(()=>r.read(0,1),/closed/i)});
 await test("short read charged and rejected",async()=>{const r=createRangeReader({size:8,slice(){return {async arrayBuffer(){return new ArrayBuffer(1)}}}});await rejects(()=>r.read(0,2),/short read/i);assert(r.stats().requestedBytes===2&&!r.stats().busy,"bad failure state")});
 await test("virtual 1 GiB tail read",async()=>{const r=createRangeReader(makeSource(1073741824));const b=await r.read(r.size-1024,1024);assert(b.length===1024&&b[1023]===255&&r.stats().requestedBytes===1024,"bad tail read")});
 const p=(page,resources=[],overheadBytes=1)=>({page,resources,overheadBytes}),resource=(id,bytes)=>({id,bytes});
 await test("shared resource once per group",()=>{const a=resource("a",5),r=planPageGroups([p(1,[a,a]),p(2,[a])],{maxEstimatedBytes:7});assert(r.groups.length===1&&r.groups[0].estimatedBytes===7,"wrong estimate")});
 await test("shared resource charged after split",()=>{const a=resource("a",5),r=planPageGroups([p(1,[a]),p(2,[a])],{maxPages:1});assert(r.groups.length===2&&r.groups.every(g=>g.estimatedBytes===6),"incorrect split cost")});
 await test("estimate cap splits",()=>{const r=planPageGroups([p(1,[resource("a",5)]),p(2,[resource("b",5)])],{maxEstimatedBytes:8});assert(r.groups.length===2,"split missing")});
 await test("oversized page rejected",()=>rejects(()=>planPageGroups([p(1,[resource("a",10)])],{maxEstimatedBytes:10}),/single page/i));
 await test("unknown resource rejected",()=>rejects(()=>planPageGroups([p(1,[{id:"a"}])]),/unverified/i));
 await test("inconsistent resource rejected",()=>rejects(()=>planPageGroups([p(1,[resource("a",1)]),p(2,[resource("a",2)])]),/inconsistent/i));
 await test("page sequence rejected",()=>rejects(()=>planPageGroups([p(2)]),/unverified/i));
 await test("group cap",()=>rejects(()=>planPageGroups([p(1),p(2)],{maxGroups:1,maxPages:1}),/group limit/i));
 await test("resource count cap",()=>rejects(()=>planPageGroups([p(1,[resource("a",1),resource("b",1)])],{maxTotalResources:1}),/resource limit/i));
 await test("500 page coverage",()=>{const pages=Array.from({length:500},(_,i)=>p(i+1,[resource("shared",1048576)],65536));const r=planPageGroups(pages);assert(r.groups.length===16&&r.groups[0].startPage===1&&r.groups.at(-1).endPage===500&&r.groups.every((g,i)=>!i||g.startPage===r.groups[i-1].endPage+1),"coverage gap")});
 return checks;
}
