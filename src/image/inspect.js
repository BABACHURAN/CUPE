// Bounded header inspection, not a full format validator or decoder.
export const HEADER_LIMIT = 1024 * 1024;
const ascii=(a,i,n)=>String.fromCharCode(...a.subarray(i,i+n));
const u24=(a,i)=>a[i]+256*a[i+1]+65536*a[i+2];
function result(format,width,height){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
    !Number.isSafeInteger(width*height))throw new Error("Invalid image dimensions");
 return {format,width,height};
}
export function inspectHeader(a){
 if(!(a instanceof Uint8Array))throw new TypeError("Expected image header bytes");
 const d=new DataView(a.buffer,a.byteOffset,a.byteLength);
 if(a.length>=24 && [137,80,78,71,13,10,26,10].every((v,i)=>a[i]===v)){
  if(d.getUint32(8)!==13||ascii(a,12,4)!=="IHDR")throw Error("Invalid PNG header");
  return result("png",d.getUint32(16),d.getUint32(20));
 }
 if(a.length>=2&&a[0]===255&&a[1]===216){
  let p=2;
  while(p<a.length){
   if(a[p++]!==255)throw Error("Invalid JPEG marker");
   while(p<a.length&&a[p]===255)p++;
   if(p>=a.length)break;
   const m=a[p++];
   if(m===0xda||m===0xd9)break;
   if(m===0x01||(m>=0xd0&&m<=0xd7))continue;
   if(p+2>a.length)break;
   const len=d.getUint16(p);
   if(len<2)throw Error("Invalid JPEG segment");
   if(p+len>a.length)break;
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m)){
    if(len<8)throw Error("Invalid JPEG frame");
    return result("jpeg",d.getUint16(p+5),d.getUint16(p+3));
   }
   p+=len;
  }
  throw Error("JPEG dimensions not found in bounded header");
 }
 if(a.length>=20&&ascii(a,0,4)==="RIFF"&&ascii(a,8,4)==="WEBP"){
  const kind=ascii(a,12,4),size=d.getUint32(16,true);
  if(kind==="VP8X"&&size>=10&&a.length>=30){
   if(a[20]&2)throw Error("Animated WebP is not supported");
   return result("webp",1+u24(a,24),1+u24(a,27));
  }
  if(kind==="VP8L"&&size>=5&&a.length>=25&&a[20]===0x2f){
   const v=d.getUint32(21,true);
   return result("webp",1+(v&0x3fff),1+((v>>>14)&0x3fff));
  }
  if(kind==="VP8 "&&size>=10&&a.length>=30&&!(a[20]&1)&&a[23]===157&&a[24]===1&&a[25]===42)
   return result("webp",d.getUint16(26,true)&0x3fff,d.getUint16(28,true)&0x3fff);
  throw Error("Unsupported or incomplete WebP header");
 }
 throw Error("Unsupported or incomplete image header; choose JPEG, PNG or WebP");
}
export async function inspectImage(blob){
 return inspectHeader(new Uint8Array(await blob.slice(0,HEADER_LIMIT).arrayBuffer()));
}
// Own the encoded bytes immediately: Android picker File handles can expire.
// This is a single source read; no full-resolution pixel decode occurs here.
export const MAX_ENCODED_BYTES = 32 * 1024 * 1024;
export async function snapshotImage(source){
 if(!source||!Number.isSafeInteger(source.size)||source.size<1)throw Error("Empty image file");
 if(source.size>MAX_ENCODED_BYTES)throw RangeError("Encoded image exceeds 32 MiB snapshot limit");
 let buffer;
 try{buffer=await source.arrayBuffer();}
 catch(e){throw new Error("File read failed ("+(e.name||"Error")+"). Select the image again from local Downloads or DCIM.",{cause:e});}
 if(buffer.byteLength!==source.size)throw Error("Incomplete file read. Select the image again.");
 const meta=inspectHeader(new Uint8Array(buffer,0,Math.min(buffer.byteLength,HEADER_LIMIT)));
 const type=meta.format==="jpeg"?"image/jpeg":"image/"+meta.format;
 return {...meta,blob:new Blob([buffer],{type}),encodedBytes:buffer.byteLength};
}
// A policy estimate, not a hard browser memory limit. Two RGBA-sized surfaces
// are allowed for decoder/bitmap overhead; grayscale and strip buffers separate.
export function planDecode(width,height,budgetBytes,encodedBytes=0){
 const {width:w,height:h}=result("image",width,height);
 if(!Number.isSafeInteger(budgetBytes)||budgetBytes<1)throw RangeError("Invalid decode budget");
 if(Math.max(w,h)>16384)throw RangeError("Image side exceeds the experimental 16384 px compatibility limit");
 if(!Number.isSafeInteger(encodedBytes)||encodedBytes<0||encodedBytes>MAX_ENCODED_BYTES)throw RangeError("Invalid encoded size");
 const pixels=w*h,stripBytes=8*Math.max(w,h)*Math.min(64,Math.min(w,h));
 const estimatedBytes=9*pixels+stripBytes+4*1024*1024+encodedBytes;
 if(estimatedBytes>budgetBytes)throw RangeError("Estimated decode working set "+(estimatedBytes/1048576).toFixed(1)+" MiB exceeds selected decode budget "+(budgetBytes/1048576)+" MiB. Choose a larger explicit budget or smaller image.");
 return {pixels,estimatedBytes,stripBytes,budgetBytes,encodedBytes};
}
