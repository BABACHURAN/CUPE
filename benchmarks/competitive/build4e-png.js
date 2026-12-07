// Dependency-free PNG container around the native zlib/DEFLATE stream.
// W3C PNG: https://www.w3.org/TR/png/
// 8-bit grayscale, no alpha, filter 0, non-interlaced; exact sample values.
const BLOCK=65536,MAX_SIDE=16384;
const SIGNATURE=Uint8Array.of(137,80,78,71,13,10,26,10);
const CRC_TABLE=Uint32Array.from({length:256},(_,i)=>{
 let c=i;for(let j=0;j<8;j++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0;
});
function chunk(type,data){
 const bytes=new Uint8Array(data.length+12),view=new DataView(bytes.buffer);
 view.setUint32(0,data.length);
 for(let i=0;i<4;i++)bytes[4+i]=type.charCodeAt(i);
 bytes.set(data,8);
 let crc=0xffffffff;
 for(let i=4;i<8+data.length;i++)crc=CRC_TABLE[(crc^bytes[i])&255]^(crc>>>8);
 view.setUint32(8+data.length,(crc^0xffffffff)>>>0);
 return bytes;
}
export function planPngExport(w,h){
 if(![w,h].every(Number.isSafeInteger)||w<1||h<1||w>MAX_SIDE||h>MAX_SIDE)
  throw new RangeError("Invalid PNG dimensions");
 const rowBytes=w+1,rowsPerBlock=Math.max(1,Math.floor(BLOCK/rowBytes));
 return {width:w,height:h,pixels:w*h,rowBytes,rowsPerBlock,
  maxRawBlockBytes:Math.min(h,rowsPerBlock)*rowBytes,
  maxIdatPayloadBytes:BLOCK,rgbaCanvasBytes:4*w*h};
}
export async function encodeGrayscaleRowsPng(rows,w,h,{signal=new AbortController().signal,onProgress=()=>{},reserve=()=>()=>{}}={}){
 const plan=planPngExport(w,h);
 const iterator=rows[Symbol.asyncIterator]();
 signal.throwIfAborted();
 if(typeof CompressionStream!=="function")throw new Error("Native compression unavailable. Choose canvas export explicitly.");
 const header=new Uint8Array(13),dv=new DataView(header.buffer);
 dv.setUint32(0,w);dv.setUint32(4,h);header[8]=8; // grayscale color type 0
 const parts=[SIGNATURE,chunk("IHDR",header)];
 let y=0,last=performance.now(),maxRawBlockBytes=0,maxIdatPayloadBytes=0,
  maxCompressorChunkBytes=0,idatChunks=0,compressedBytes=0;
 const releaseBlock=reserve(plan.maxRawBlockBytes);
 let reader;
 try{
 const source=new ReadableStream({
  async pull(controller){
   signal.throwIfAborted();
   if(y===h){const tail=await iterator.next();if(!tail.done)throw Error('Too many rows');controller.close();return;}
   const n=Math.min(plan.rowsPerBlock,h-y),raw=new Uint8Array(n*plan.rowBytes);
   for(let j=0;j<n;j++){
    signal.throwIfAborted();const item=await iterator.next();
    if(item.done||!(item.value instanceof Uint8Array)||item.value.length!==w)throw Error('Invalid or missing row');
    raw.set(item.value,j*plan.rowBytes+1);
   }
   maxRawBlockBytes=Math.max(maxRawBlockBytes,raw.length);
   y+=n;
   controller.enqueue(raw);
   onProgress(Math.min(.95,.95*y/h));
   if(performance.now()-last>=16){
    await new Promise(resolve=>setTimeout(resolve,0));
    signal.throwIfAborted();last=performance.now();
   }
  }
 },{highWaterMark:0});
 reader=source.pipeThrough(new CompressionStream("deflate"),{signal}).getReader();
  for(;;){
   signal.throwIfAborted();
   const {done,value}=await reader.read();
   if(done)break;
   signal.throwIfAborted();
   maxCompressorChunkBytes=Math.max(maxCompressorChunkBytes,value.byteLength);
   for(let i=0;i<value.byteLength;i+=BLOCK){
    const payload=value.subarray(i,Math.min(value.byteLength,i+BLOCK));
    maxIdatPayloadBytes=Math.max(maxIdatPayloadBytes,payload.length);
    parts.push(chunk("IDAT",payload));idatChunks++;compressedBytes+=payload.length;
   }
  }
  signal.throwIfAborted();
  parts.push(chunk("IEND",new Uint8Array(0)));
  const blob=new Blob(parts,{type:"image/png"});
  signal.throwIfAborted();onProgress(1);signal.throwIfAborted();
  return {blob,stats:{format:"png",colorType:0,bitDepth:8,filter:0,
    width:w,height:h,outputBytes:blob.size,compressedBytes,idatChunks,
    maxRawBlockBytes,maxIdatPayloadBytes,maxCompressorChunkBytes,
    rgbaCanvasBytesAvoided:plan.rgbaCanvasBytes,
    note:"One raw staging block reserved; input, retained PNG chunks, stream queues and native compression overhead are outside tracked accounting."}};
 }catch(e){if(reader)await reader.cancel(e).catch(()=>{});throw e;}
 finally{try{reader?.releaseLock();await iterator.return?.();}finally{releaseBlock();}}
}
