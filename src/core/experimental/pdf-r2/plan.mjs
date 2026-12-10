// R2 research: conservative exact encoded-image alias planner, NOT a PDF writer.
// Caller must independently admit the document and validate any future rewrite.
export async function planExactImages(json,readRaw,options={}){
 const {maxCacheBytes=4*1048576,maxReadBytes=32*1048576,maxImageBytes=1048576,maxComparisons=4096,maxObjects=12000}=options;
 if(![maxCacheBytes,maxReadBytes,maxImageBytes,maxComparisons,maxObjects].every(x=>Number.isSafeInteger(x)&&x>=0))throw RangeError("Invalid budget");
 if(json?.version!==2||json?.encrypt?.encrypted!==false||!Array.isArray(json.qpdf)||json.qpdf.length!==2||typeof readRaw!=="function")throw Error("Unverified input");
 const objects=json.qpdf[1];if(!objects||typeof objects!=="object"||Array.isArray(objects))throw Error("Invalid objects");
 const entries=Object.entries(objects);if(entries.length>maxObjects)throw Error("Object budget");
 const allowed=new Set(["/Type","/Subtype","/Width","/Height","/BitsPerComponent","/ColorSpace","/Filter","/Length"]);
 const groups=new Map(),aliases=[];let cacheBytes=0,readBytes=0,comparisons=0,eligible=0,skipped=0,savedEncodedBytes=0;
 for(const [key,obj] of entries){
  const d=obj?.stream?.dict;if(d?.["/Subtype"]!=="/Image")continue;
  const n=d["/Length"],w=d["/Width"],h=d["/Height"],bits=d["/BitsPerComponent"],cs=d["/ColorSpace"],filter=d["/Filter"]??null;
  if(!/^obj:[1-9]\d* \d+ R$/.test(key)||d["/Type"]!=="/XObject"||Object.keys(d).some(k=>!allowed.has(k))||!["/DeviceGray","/DeviceRGB"].includes(cs)||![null,"/FlateDecode","/DCTDecode"].includes(filter)||![n,w,h].every(x=>Number.isSafeInteger(x)&&x>0)||bits!==8||w>32768||h>32768||w*h>40000000||n>maxImageBytes||(!filter&&n!==w*h*(cs==="/DeviceRGB"?3:1))){skipped++;continue}
  eligible++;
  if(readBytes+n>maxReadBytes){skipped++;continue}
  readBytes+=n;
  const bytes=await readRaw(key.slice(4),n);
  if(!(bytes instanceof Uint8Array)||bytes.byteLength!==n)throw Error("Unverified raw stream bytes");
  let hash=2166136261;for(const b of bytes)hash=Math.imul(hash^b,16777619)>>>0;
  // Hash is only a bucket accelerator; equality always uses every encoded byte.
  const signature=JSON.stringify([w,h,bits,cs,filter,n,hash]),bucket=groups.get(signature)??[];
  let match=null,budgetHit=false;
  for(const entry of bucket){
   if(comparisons>=maxComparisons){budgetHit=true;break}comparisons++;
   let equal=true;for(let i=0;i<n;i++)if(entry.bytes[i]!==bytes[i]){equal=false;break}
   if(equal){match=entry.ref;break}
  }
  if(match){aliases.push({from:key.slice(4),to:match,encodedBytes:n});savedEncodedBytes+=n}
  else if(!budgetHit&&cacheBytes+n<=maxCacheBytes){bucket.push({ref:key.slice(4),bytes:Uint8Array.from(bytes)});groups.set(signature,bucket);cacheBytes+=n}
  else skipped++;
 }
 return {aliases,eligible,skipped,cacheBytes,readBytes,comparisons,savedEncodedBytes,scope:"plan-only; no PDF mutation or semantic admission"};
}
export async function testPlanner(){
 const assert=(v,m)=>{if(!v)throw Error(m)};
 const b=Uint8Array.of(11,22,33,44);
 const image=(patch={})=>({stream:{dict:{"/Type":"/XObject","/Subtype":"/Image","/Width":2,"/Height":2,"/BitsPerComponent":8,"/ColorSpace":"/DeviceGray","/Length":4,...patch}}});
 const fixture=(dicts)=>({version:2,encrypt:{encrypted:false},qpdf:[{},Object.fromEntries(dicts.map((d,i)=>["obj:"+(i+1)+" 0 R",image(d)]))]});
 const checks=[];
 async function run(name,fn){await fn();checks.push(name)}
 const read=async()=>b;
 await run("exact duplicates",async()=>{const p=await planExactImages(fixture([{}, {}, {}]),read);assert(p.aliases.length===2&&p.aliases.every(a=>a.to==="1 0 R")&&p.savedEncodedBytes===8,"duplicate mismatch")});
 await run("same length different bytes",async()=>{const p=await planExactImages(fixture([{},{}]),async r=>r==="1 0 R"?b:Uint8Array.of(11,22,33,45));assert(!p.aliases.length,"false alias")});
 await run("different geometry",async()=>{const p=await planExactImages(fixture([{}, {"/Width":1,"/Height":4}]),read);assert(!p.aliases.length,"geometry alias")});
 await run("different filter",async()=>{const p=await planExactImages(fixture([{}, {"/Filter":"/FlateDecode"}]),read);assert(!p.aliases.length,"filter alias")});
 for(const key of ["/SMask","/Mask","/Decode","/DecodeParms","/Metadata","/Intent","/Interpolate","/Alternates","/OC"])await run("skip "+key,async()=>{const p=await planExactImages(fixture([{}, {[key]:"5 0 R"}]),read);assert(!p.aliases.length&&p.skipped===1,"complex image alias")});
 await run("cache budget",async()=>{const p=await planExactImages(fixture([{},{}]),read,{maxCacheBytes:3});assert(!p.aliases.length&&p.cacheBytes===0,"cache overflow")});
 await run("read budget",async()=>{let n=0;const p=await planExactImages(fixture([{}, {}, {}]),async()=>{n++;return b},{maxReadBytes:8});assert(n===2&&p.readBytes===8&&p.aliases.length===1,"read overflow")});
 await run("comparison budget",async()=>{const p=await planExactImages(fixture([{},{}]),read,{maxComparisons:0});assert(!p.aliases.length&&p.comparisons===0,"comparison overflow")});
 await run("reject malformed stream length",async()=>{let rejected=false;try{await planExactImages(fixture([{}]),async()=>Uint8Array.of(1))}catch{rejected=true}assert(rejected,"bad length accepted")});
 await run("reject encrypted",async()=>{const j=fixture([{}]);j.encrypt.encrypted=true;let rejected=false;try{await planExactImages(j,read)}catch{rejected=true}assert(rejected,"encryption accepted")});
 await run("no graph mutation",async()=>{const j=fixture([{},{}]),s=JSON.stringify(j);await planExactImages(j,read);assert(s===JSON.stringify(j),"input mutated")});
 return checks;
}
