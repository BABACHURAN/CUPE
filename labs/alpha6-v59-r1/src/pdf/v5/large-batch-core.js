import {monoCandidates} from './mono-select.js';
import {resizeCandidate} from './resolution.js';
import {deflateVerified} from './edge-tone.js';
import {fingerprint,sameBlob} from './dedup.js';
// ABP research fork of the validated canonical parser (f21c46f3). Strict subset only.
// Dedicated worker writes one bounded batch directly into an OPFS transaction.
// No general PDF parser, no rasterization, no external runtime dependency.
// Source is an immutable Blob; existing image payloads are sliced, not copied wholesale.
// Only exact canonical single-image pages, contiguous classic xref, raw/Flate
// DeviceGray/DeviceRGB 8-bit or DeviceGray 1-bit. Everything else returns original.
const MiB=1048576,encoder=new TextEncoder(),decoder=new TextDecoder('latin1');
const bytes=s=>encoder.encode(s);
const unsupported=()=>{throw new Error('Unsupported canonical scan PDF');};
const limits=Object.freeze({sourceBytes:1100*MiB,pages:1000,imageBytes:40*MiB,retainedBytes:128*MiB,headerBytes:16384,xrefBytes:131072,chunkBytes:256*1024,timeoutMs:120000});
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
function checkedInt(x,min,max){const n=Number(x);if(!Number.isSafeInteger(n)||n<min||n>max)unsupported();return n;}
function abortError(){return new DOMException('Aborted','AbortError');}
export async function writeCanonicalBatch(source,{handle,startPage=0,position=0,maxBatchPages=3,maxBatchBytes=32*MiB,mode='all',dedupIndex=[],signal=new AbortController().signal,onProgress=()=>{},budget={}}={}){
 if(!(source instanceof Blob)||source.size===0)throw new TypeError('Expected a nonempty Blob');
 const cap={...limits};
 for(const [k,v] of Object.entries(budget)){if(!Object.hasOwn(limits,k)||!Number.isSafeInteger(v)||v<1||v>limits[k])throw new RangeError('Invalid budget '+k);cap[k]=v;}
 if(!handle||!Number.isSafeInteger(startPage)||startPage<0||!Number.isSafeInteger(position)||position<0||!Number.isSafeInteger(maxBatchPages)||maxBatchPages<1||maxBatchPages>20||!Number.isSafeInteger(maxBatchBytes)||maxBatchBytes<1||maxBatchBytes>64*MiB)throw Error('Invalid batch configuration');
 if(!['baseline','mono','resize','dedup','exact','all'].includes(mode)||!Array.isArray(dedupIndex)||dedupIndex.length>1000)throw Error('research-mode');
 const started=performance.now();let changed=0,retained=0,readBytes=0;const decisions=[],addedIndex=[];const index=new Map();for(const e of dedupIndex){if(typeof e.key!=='string'||e.key.length>180||!Number.isSafeInteger(e.id)||e.id<5||e.id>=5+startPage*3||!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<0||e.end<=e.start||e.end>source.size)throw Error('dedup-index');const group=index.get(e.key)??[];group.push(e);index.set(e.key,group);}
 const result=(_blob,reason)=>{throw Error(reason);};
 function check(){if(signal.aborted)throw signal.reason??abortError();if(performance.now()-started>cap.timeoutMs)throw Error('time-budget');}
 async function read(start,end){check();if(start<0||end<start||end>source.size||end-start>Math.max(cap.headerBytes,cap.xrefBytes,cap.chunkBytes))unsupported();const a=new Uint8Array(await source.slice(start,end).arrayBuffer());readBytes+=a.length;check();return a;}
 async function str(start,end){return decoder.decode(await read(start,end));}
 // Demand bounded, exact byte equality with the original raw pixel stream after inflate.
 async function verifyRaw(blob,offset,length){
  const reader=blob.stream().pipeThrough(new DecompressionStream('deflate')).getReader();let n=0;
  try{for(;;){check();const {done,value}=await reader.read();if(done)break;if(n+value.length>length)return false;
   for(let i=0;i<value.length;i+=cap.chunkBytes){const sub=value.subarray(i,i+cap.chunkBytes);if(!same(sub,await read(offset+n+i,offset+n+i+sub.length)))return false;}n+=value.length;
  }return n===length;}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 // Original Flate streams are copied unchanged, but require bounded exact decoded length.
 async function validateFlate(blob,length){
  const reader=blob.stream().pipeThrough(new DecompressionStream('deflate')).getReader();let n=0;
  try{for(;;){check();const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>length)unsupported();}if(n!==length)unsupported();}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 }
 async function compress(raw,max){
  const r=raw.stream().pipeThrough(new CompressionStream('deflate')).getReader();const parts=[];let n=0;
  try{for(;;){check();const {done,value}=await r.read();if(done)break;n+=value.length;if(n>=max)return null;parts.push(value);}
   return new Blob(parts);
  }finally{await r.cancel().catch(()=>{});r.releaseLock();}
 }
 check();
 if(source.size>cap.sourceBytes)return result(source,'source-budget');
 if(typeof CompressionStream!=='function'||typeof DecompressionStream!=='function')return result(source,'codec-unavailable');
 try{
  const tailStart=Math.max(0,source.size-cap.xrefBytes),tail=await str(tailStart,source.size);
  const m=/startxref\n(\d+)\n%%EOF\n$/.exec(tail);if(!m)unsupported();
  const xref=checkedInt(m[1],tailStart,source.size-1),t=tail.slice(xref-tailStart);
  const head=/^xref\n0 (\d+)\n0000000000 65535 f \n/.exec(t);if(!head)unsupported();
  const n=checkedInt(head[1],6,3*cap.pages+3);if((n-3)%3)unsupported();
  const count=(n-3)/3;if(count<1||count>cap.pages)unsupported();
  const off=[0];let pos=head[0].length;
  for(let i=1;i<n;i++){
   const row=/^(\d{10}) 00000 n \n/.exec(t.slice(pos));if(!row)unsupported();
   const start=checkedInt(row[1],1,xref-1);if(start<=off[i-1])unsupported();off.push(start);pos+=row[0].length;
  }
  const trailer='trailer\n<< /Size '+n+' /Root 1 0 R >>\n';
  if(t.slice(pos)!==trailer+'startxref\n'+xref+'\n%%EOF\n')unsupported();
  off.push(xref);
  const header=await read(0,off[1]);
  // Exact header generated by supported canonical writer.
  if(!same(header,new Uint8Array([37,80,68,70,45,49,46,52,10,37,226,227,207,211,10])))unsupported();
  const ids=Array.from({length:count},(_,i)=>3+i*3);
  const catalog='1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const tree='2 0 obj\n<< /Type /Pages /Count '+count+' /Kids ['+ids.map(i=>i+' 0 R').join(' ')+'] >>\nendobj\n';
  if(await str(off[1],off[2])!==catalog||await str(off[2],off[3])!==tree)unsupported();
  if(startPage>=count||handle.getSize()!==position)unsupported();
  const newOff=[];
  async function append(part){
   for(let at=0;at<part.size;at+=cap.chunkBytes){
    check();const data=new Uint8Array(await part.slice(at,Math.min(part.size,at+cap.chunkBytes)).arrayBuffer());
    let written=0;
    while(written<data.length){check();const n=handle.write(data.subarray(written),{at:position});if(!Number.isSafeInteger(n)||n<=0||n>data.length-written)throw Error('short-write');written+=n;position+=n;}
    if(position>=source.size)throw Error('output-not-smaller');
   }
  }
  async function add(id,part){newOff.push([id,position]);await append(part);}
  if(startPage===0){
   if(position!==0)unsupported();
   await append(source.slice(0,off[1]));
   await add(1,source.slice(off[1],off[2]));await add(2,source.slice(off[2],off[3]));
  }
  let endPage=startPage,batchBytes=0;
  // Canonical page and image geometry syntax only. No rotation, annotations,
  // text, arbitrary operators, masks, metadata, encryption or indirect lengths.
  const number='(?:[0-9]+(?:\\.[0-9]+)?)';
  for(let i=startPage;i<count&&i<startPage+maxBatchPages;i++){
   check();const id=ids[i],page=await str(off[id],off[id+1]);
   const re=new RegExp('^'+id+' 0 obj\\n<< /Type /Page /Parent 2 0 R /MediaBox \\[0 0 ('+number+') ('+number+')\\] /Resources << /XObject << /Im0 '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>\\nendobj\\n$');
   const pm=re.exec(page);if(!pm||Number(pm[1])<=0||Number(pm[2])<=0||Number(pm[1])>14400||Number(pm[2])>14400)unsupported();
   const commands='q '+pm[1]+' 0 0 '+pm[2]+' 0 0 cm /Im0 Do Q\n';
   const expected=(id+1)+' 0 obj\n<< /Length '+commands.length+'  >>\nstream\n'+commands+'\nendstream\nendobj\n';
   if(await str(off[id+1],off[id+2])!==expected)unsupported();
   const j=id+2,start=off[j],end=off[j+1],prefix=await str(start,Math.min(end,start+1024));
   const im=new RegExp('^'+j+' 0 obj\\n<< /Length (\\d+) /Type /XObject /Subtype /Image /Width (\\d+) /Height (\\d+) /ColorSpace /(DeviceGray|DeviceRGB) /BitsPerComponent (1|8) ?( /Filter /FlateDecode|/Filter /FlateDecode)? >>\\nstream\\n').exec(prefix);
   if(!im)unsupported();
   const len=checkedInt(im[1],1,cap.imageBytes),w=checkedInt(im[2],1,20000),h=checkedInt(im[3],1,20000),channels=im[4]==='DeviceRGB'?3:1,bits=Number(im[5]);
   if(bits===1&&channels!==1)unsupported();
   const rawLen=checkedInt(Math.ceil(w*channels*bits/8)*h,1,cap.imageBytes);
   const payloadStart=start+im[0].length,payloadEnd=payloadStart+len;
   if(payloadEnd>end||end-payloadEnd!==18||await str(payloadEnd,end)!=='\nendstream\nendobj\n')unsupported();
   const cost=Math.max(rawLen,end-off[id]);
   if(cost>maxBatchBytes)throw Error('single-page-batch-budget');
   if(batchBytes+cost>maxBatchBytes)break;
   batchBytes+=cost;
   const payload=source.slice(payloadStart,payloadEnd);let next=source.slice(start,end),selected='original',newPage=source.slice(off[id],off[id+1]),metrics=null,attempts=[];
   // Validate incoming stream before reuse. Only canonical page commands admitted.
   if(im[6])await validateFlate(payload,rawLen);else if(len!==rawLen)unsupported();
   let key=null,duplicate=null;
   if(mode==='dedup'||mode==='exact'||mode==='all'){
    key=await fingerprint(payload,[w,h,channels,bits,Boolean(im[6]),pm[1],pm[2]].join('/'),signal);
    for(const e of index.get(key)??[]){check();if(await sameBlob(payload,source.slice(e.start,e.end),signal)){duplicate=e;break;}}
   }
   if(duplicate){
    const p=page.replace('/Im0 '+j+' 0 R','/Im0 '+duplicate.id+' 0 R');
    const nullObj=new Blob([bytes(j+' 0 obj\nnull\nendobj\n')]);
    if(p.length+nullObj.size<newPage.size+next.size){newPage=new Blob([bytes(p)]);next=nullObj;selected='dedup';metrics={sharedObject:duplicate.id,exactSourceBytes:true};}
   }
   const object=(blob,bpc,filter,dw=w,dh=h,params='')=>new Blob([bytes(j+' 0 obj\n<< /Length '+blob.size+' /Type /XObject /Subtype /Image /Width '+dw+' /Height '+dh+' /ColorSpace /'+im[4]+' /BitsPerComponent '+bpc+' /Filter '+filter+params+' >>\nstream\n'),blob,bytes('\nendstream\nendobj\n')]);
   function offer(candidate,codec,m){attempts.push({codec,bytes:candidate.size});if(candidate.size<next.size){next=candidate;selected=codec;metrics=m;}}
   if(!duplicate){
    if(!im[6]&&retained<cap.retainedBytes){const z=await compress(payload,Math.min(len,cap.retainedBytes-retained));if(z){if(!await verifyRaw(z,payloadStart,rawLen))unsupported();offer(object(z,bits,'/FlateDecode'),'exact-flate',{exact:true});}}
    // Per-image decoded cap remains independent of source size.
    if(rawLen<=8*MiB&&((channels===1&&(mode==='mono'||mode==='exact'||mode==='all'))||(bits===8&&(mode==='resize'||mode==='all')))){
     let raw;
     if(im[6]){const r=payload.stream().pipeThrough(new DecompressionStream('deflate')).getReader();raw=new Uint8Array(rawLen);let at=0;try{for(;;){check();const {done,value}=await r.read();if(done)break;if(at+value.length>rawLen)unsupported();raw.set(value,at);at+=value.length;}if(at!==rawLen)unsupported();}finally{await r.cancel().catch(()=>{});r.releaseLock();}}
     else raw=new Uint8Array(await payload.arrayBuffer());
     if(channels===1&&(mode==='mono'||mode==='exact'||mode==='all')){const m=await monoCandidates(raw,w,h,bits,{signal});if(m.reason)attempts.push({codec:'mono',reason:m.reason});else{attempts.push(...m.attempts);offer(object(m.blob,m.bits,m.filter,w,h,m.params),m.codec,{exact:true,packedBytes:m.explicitPackedBytes});}}
     if(bits===8&&(mode==='resize'||mode==='all')){const r=resizeCandidate(raw,w,h,channels,+pm[1],+pm[2],{signal});if(r.reason)attempts.push({codec:'resize',reason:r.reason});else{const z=await deflateVerified(r.pixels,signal);offer(object(z,8,'/FlateDecode',r.width,r.height),'resize-guarded',r.metrics);}}
    }
    if(key&&(index.get(key)?.length??0)<4){const entry={key,id:j,start:payloadStart,end:payloadEnd};addedIndex.push(entry);const group=index.get(key)??[];group.push(entry);index.set(key,group);}
   }
   if(selected!=='original'){changed++;retained+=next.size;}
   decisions.push({page:i+1,object:j,selected,sourceObjectBytes:end-start,outputObjectBytes:next.size,metrics,attempts});
   await add(id,newPage);await add(id+1,source.slice(off[id+1],off[id+2]));await add(j,next);endPage=i+1;
   onProgress({page:i+1,total:count,changedImages:changed});check();
  }
  if(endPage<=startPage)unsupported();
  check();handle.flush();
  return {startPage,endPage,count,position,offsets:newOff,changedImages:changed,batchBytes,decisions,addedIndex,retainedReplacementBytes:retained,explicitSliceReadBytes:readBytes,elapsedMs:performance.now()-started};
 }catch(e){if(signal.aborted)throw signal.reason??abortError();throw e;}
}
export {limits as canonicalBatchLimits};
