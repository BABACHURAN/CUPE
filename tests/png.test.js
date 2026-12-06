import test from "node:test";
import assert from "node:assert/strict";
import {inflateSync} from "node:zlib";
import {encodeGrayscalePng,planPngExport} from "../src/image/png.js";
function crc32(bytes){
 let c=0xffffffff;
 for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);}
 return (c^0xffffffff)>>>0;
}
async function readPng(blob,w,h,input){
 const data=Buffer.from(await blob.arrayBuffer());
 assert.deepEqual([...data.subarray(0,8)],[137,80,78,71,13,10,26,10]);
 let pos=8;const types=[],idat=[];
 while(pos<data.length){
  assert.ok(pos+12<=data.length);
  const len=data.readUInt32BE(pos),type=data.toString("ascii",pos+4,pos+8),end=pos+8+len;
  assert.ok(end+4<=data.length);
  assert.equal(data.readUInt32BE(end),crc32(data.subarray(pos+4,end)));
  const payload=data.subarray(pos+8,end);types.push(type);
  if(type==="IHDR"){
   assert.equal(len,13);assert.equal(payload.readUInt32BE(0),w);assert.equal(payload.readUInt32BE(4),h);
   assert.deepEqual([...payload.subarray(8)],[8,0,0,0,0]);
  }else if(type==="IDAT"){assert.ok(len<=65536);idat.push(payload);}
  else if(type==="IEND")assert.equal(len,0);
  else assert.fail("Unexpected PNG chunk: "+type);
  pos=end+4;
 }
 assert.equal(pos,data.length);assert.equal(types[0],"IHDR");assert.equal(types.at(-1),"IEND");
 assert.ok(types.slice(1,-1).every(t=>t==="IDAT")&&idat.length>0);
 const raw=inflateSync(Buffer.concat(idat));
 assert.equal(raw.length,(w+1)*h);
 for(let y=0;y<h;y++){
  assert.equal(raw[y*(w+1)],0);
  assert.deepEqual(raw.subarray(y*(w+1)+1,(y+1)*(w+1)),Buffer.from(input.subarray(y*w,(y+1)*w)));
 }
 return idat.length;
}
test("PNG signature, CRC, IHDR, zlib stream, dimensions and exact pixels",async()=>{
 let seed=42;
 for(const [w,h,pattern] of [[1,1,"white"],[1,31,"binary"],[31,1,"binary"],[3072,67,"binary"],[1021,257,"random"],[513,129,"gray"]]){
  const input=Uint8Array.from({length:w*h},(_,i)=>{
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   return pattern==="white"?255:pattern==="binary"?(i%11?255:0):pattern==="random"?seed>>>24:i&255;
  });
  const original=input.slice(),progress=[];
  const {blob,stats}=await encodeGrayscalePng(input,w,h,{onProgress:p=>progress.push(p)});
  assert.equal(blob.type,"image/png");assert.equal(stats.outputBytes,blob.size);
  assert.equal(stats.idatChunks,await readPng(blob,w,h,input));
  if(pattern==="random")assert.ok(stats.idatChunks>1);
  assert.equal(stats.rgbaCanvasBytesAvoided,4*w*h);
  assert.ok(stats.maxRawBlockBytes<=65536&&stats.maxIdatPayloadBytes<=65536);
  assert.equal(progress.at(-1),1);assert.ok(progress.every((p,i)=>i===0||p>=progress[i-1]));
  assert.deepEqual(input,original);
 }
});
test("large document planning does not require RGBA canvas",()=>{
 const p=planPngExport(3072,4080);
 assert.equal(p.rgbaCanvasBytes,50135040);
 assert.equal(p.maxRawBlockBytes,64533);
 assert.equal(p.pixels,12533760);
 for(const args of [[0,1],[-1,1],[1.5,2],[16385,1]])assert.throws(()=>planPngExport(...args),RangeError);
});
test("invalid input and cancellation recovery",async()=>{
 await assert.rejects(encodeGrayscalePng(new Uint8Array(2),2,2),RangeError);
 const c=new AbortController();c.abort();
 await assert.rejects(encodeGrayscalePng(new Uint8Array(4),2,2,{signal:c.signal}),{name:"AbortError"});
 const controller=new AbortController(),data=new Uint8Array(1000*1000).fill(255);
 await assert.rejects(encodeGrayscalePng(data,1000,1000,{signal:controller.signal,onProgress:()=>controller.abort()}),{name:"AbortError"});
 const {blob}=await encodeGrayscalePng(data,1000,1000);
 await readPng(blob,1000,1000,data);
});
