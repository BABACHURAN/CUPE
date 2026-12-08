import {selectImageCodec} from '../v3/codec-selector.js';
import {segmentMrc} from './mrc.js';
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
export async function writeExperimentalBatch(source,{handle,startPage=0,position=0,maxBatchPages=1,maxBatchBytes=16*MiB,signal=new AbortController().signal,onProgress=()=>{},budget={},mode='adaptive-lossless'}={}){
 if(!(source instanceof Blob)||source.size===0)throw new TypeError('Expected a nonempty Blob');
 const cap={...limits};
 for(const [k,v] of Object.entries(budget)){if(!Object.hasOwn(limits,k)||!Number.isSafeInteger(v)||v<1||v>limits[k])throw new RangeError('Invalid budget '+k);cap[k]=v;}
 if(!handle||!Number.isSafeInteger(startPage)||startPage<0||!Number.isSafeInteger(position)||position<0||!Number.isSafeInteger(maxBatchPages)||maxBatchPages<1||maxBatchPages>20||!Number.isSafeInteger(maxBatchBytes)||maxBatchBytes<1||maxBatchBytes>64*MiB)throw Error('Invalid batch configuration');
 const started=performance.now();let changed=0,retained=0,readBytes=0;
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
   await add(1,source.slice(off[1],off[2]));await add(2,new Blob([bytes('2 0 obj\n<< /Type /Pages /Count '+count+' /Kids ['+Array.from({length:count},(_,i)=>(3+4*i)+' 0 R').join(' ')+'] >>\nendobj\n')]));
  }
  let endPage=startPage,batchBytes=0,decisions=[];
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
   const payload=source.slice(payloadStart,payloadEnd);
   const outId=3+4*i,outImage=outId+2,outMask=outId+3;
   let next=source.slice(start,end),layer=null;
   // Rewrite only the canonical object number, never the existing stream bytes.
   const oldPrefix=bytes(j+' 0 obj\n');next=new Blob([bytes(outImage+' 0 obj\n'),next.slice(oldPrefix.length)]);
   if(im[6]){await validateFlate(payload,rawLen);decisions.push({page:i+1,selected:'original-flate',exact:true,sourceImageBytes:len,outputObjectBytes:next.size,attempts:[]});}
   else{
    if(len!==rawLen)unsupported();
    if(bits===8){
     const r=await selectImageCodec(payload,{width:w,height:h,colors:channels,pointsW:Number(pm[1]),pointsH:Number(pm[2]),mode,signal,maxBytes:Math.min(len,cap.retainedBytes)});
     check();const c=r.candidate;let selected='original';
     if(c){
      const head=bytes(outImage+' 0 obj\n<< /Length '+c.blob.size+' /Type /XObject /Subtype /Image /Width '+c.width+' /Height '+c.height+' /ColorSpace /'+(c.colors===1?'DeviceGray':'DeviceRGB')+' /BitsPerComponent '+c.bits+' /Filter /'+c.filter+c.params+' >>\nstream\n');
      const candidate=new Blob([head,c.blob,bytes('\nendstream\nendobj\n')]);
      if(candidate.size<next.size){next=candidate;changed++;retained+=c.blob.size;selected=c.codec;}
     }
     let mrcAttempt=null;
     if(channels===1&&mode!=='adaptive-lossless'&&selected!=='packed-exact'&&w%2===0&&h%2===0){
      const mr=await segmentMrc(payload,w,h,{signal});check();
      if(mr.reason)mrcAttempt={reason:mr.reason};
      else{
       const {background,foreground,...metrics}=mr;
       const bg=new Blob([bytes(outImage+' 0 obj\n<< /Length '+background.byteLength+' /Type /XObject /Subtype /Image /Width '+mr.backgroundWidth+' /Height '+mr.backgroundHeight+' /ColorSpace /DeviceGray /BitsPerComponent 8 /Interpolate false /Filter /FlateDecode >>\nstream\n'),background,bytes('\nendstream\nendobj\n')]);
       const mask=new Blob([bytes(outMask+' 0 obj\n<< /Length '+foreground.byteLength+' /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ImageMask true /BitsPerComponent 1 /Decode [1 0] /Interpolate false /Filter /FlateDecode >>\nstream\n'),foreground,bytes('\nendstream\nendobj\n')]);
       // Include conservative overhead for additional resource and paint command.
       const smaller=bg.size+mask.size+256<next.size&&background.byteLength+foreground.byteLength<=cap.retainedBytes;
       mrcAttempt={reason:smaller?'selected':'not-smaller',backgroundBytes:background.byteLength,maskBytes:foreground.byteLength,...metrics};
       if(smaller){if(selected==='original')changed++;retained=background.byteLength+foreground.byteLength;next=bg;layer={mask,ink:mr.ink};selected='mrc';}
      }
     }
     decisions.push({page:i+1,selected,exact:selected==='original'||(selected!=='mrc'&&c.exact),sourceImageBytes:len,outputObjectBytes:next.size+(layer?.mask.size??0),attempts:r.attempts,mrcAttempt,elapsedMs:r.elapsedMs});
    }else if(retained<cap.retainedBytes){
     const z=await compress(payload,Math.min(len,cap.retainedBytes-retained));
     if(z){
      const objectHead=bytes(outImage+' 0 obj\n<< /Length '+z.size+' /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /'+im[4]+' /BitsPerComponent '+bits+' /Filter /FlateDecode >>\nstream\n');
      const candidate=new Blob([objectHead,z,bytes('\nendstream\nendobj\n')]);
      if(candidate.size<next.size){
       if(!await verifyRaw(z,payloadStart,rawLen))unsupported();
       next=candidate;changed++;retained+=z.size;
      }
     }
    }
   }
   if(bits===1&&!im[6])decisions.push({page:i+1,selected:next.size<end-start?'plain-bitonal':'original',exact:true,sourceImageBytes:len,outputObjectBytes:next.size,attempts:[]});
   const res='/Im0 '+outImage+' 0 R'+(layer?' /Im1 '+outMask+' 0 R':'');
   const cmd=commands+(layer?(layer.ink/255).toFixed(8)+' g\nq '+pm[1]+' 0 0 '+pm[2]+' 0 0 cm /Im1 Do Q\n':'');
   await add(outId,new Blob([bytes(outId+' 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pm[1]+' '+pm[2]+'] /Resources << /XObject << '+res+' >> >> /Contents '+(outId+1)+' 0 R >>\nendobj\n')]));
   await add(outId+1,new Blob([bytes((outId+1)+' 0 obj\n<< /Length '+cmd.length+'  >>\nstream\n'+cmd+'\nendstream\nendobj\n')]));
   await add(outImage,next);await add(outMask,layer?.mask??new Blob([bytes(outMask+' 0 obj\nnull\nendobj\n')]));endPage=i+1;
   onProgress({page:i+1,total:count,changedImages:changed});check();
  }
  if(endPage<=startPage)unsupported();
  check();handle.flush();
  return {startPage,endPage,count,position,offsets:newOff,changedImages:changed,batchBytes,retainedReplacementBytes:retained,explicitSliceReadBytes:readBytes,elapsedMs:performance.now()-started,workerHeapBytes:performance.memory?.usedJSHeapSize??null,decisions};
 }catch(e){if(signal.aborted)throw signal.reason??abortError();throw e;}
}
export {limits as experimentalBatchLimits};
