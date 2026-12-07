import test from "node:test";
import assert from "node:assert/strict";
import {inflateSync} from "node:zlib";
import {makeFixture} from "./fixtures.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaReference,sauvolaRolling} from "../../src/image/sauvola.js";
import {sauvolaPngBlocks,planBlockStream} from "./build5-block-sauvola.js";
import {encodeGrayscaleBlocksPng} from "./build5-block-png.js";
import {blockPipeline} from "./build5-runner.js";
import {pipeline,unpackPng} from "./build4ce-runner.js";
const budgetBytes=64*1024*1024;
const run=(fn,budget=budgetBytes)=>createRuntime({budgetBytes:budget}).run(fn);
test("5: block contents match independent reference across clipped windows and extreme parameters",async()=>{
 let cases=0,compared=0;
 for(const [w,h] of [[1,1],[2,7],[17,13],[33,33],[67,41]])for(const radius of [0,1,15,65535])for(const k of [0,.2,1])for(const R of [64,128,256,Number.MIN_VALUE,Number.MAX_VALUE])for(const kind of ["uniform","gradient","edge","noise","shadowed"]){
  const {pixels}=makeFixture({kind,width:w,height:h,seed:42}),opts={radius,k,R,yieldRows:h,budgetBytes},plan=planBlockStream(w,h);
  const expected=(await run(ctx=>sauvolaReference(pixels,w,h,ctx,opts))).output;
  const actual=await run(async ctx=>{
   const out=new Uint8Array(w*h);let y=0;
   for await(const block of sauvolaPngBlocks(pixels,w,h,ctx,opts)){
    assert.equal(block.length%plan.rowBytes,0);
    for(let j=0;j<block.length;j+=plan.rowBytes){assert.equal(block[j],0);out.set(block.subarray(j+1,j+plan.rowBytes),y++*w);}
   }
   assert.equal(y,h);return out;
  },plan.trackedBytes);
  assert.deepEqual(actual.output,expected,JSON.stringify({w,h,radius,k,R,kind}));
  assert.equal(actual.peakTrackedBytes,plan.trackedBytes);cases++;compared+=w*h;
 }
 console.log("BUILD5_PARITY "+JSON.stringify({cases,compared,mismatches:0}));
});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
async function verifyPng(blob,w,h,expected){
 const bytes=Buffer.from(await blob.arrayBuffer());
 assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
 let i=8,header=false,end=false,parts=[];
 while(i<bytes.length){
  assert.ok(i+12<=bytes.length);const n=bytes.readUInt32BE(i),type=bytes.toString("ascii",i+4,i+8),data=bytes.subarray(i+8,i+8+n);
  assert.ok(i+n+12<=bytes.length);assert.equal(bytes.readUInt32BE(i+8+n),crc32(bytes.subarray(i+4,i+8+n)));
  if(type==="IHDR"){assert.equal(i,8);assert.equal(n,13);assert.equal(data.readUInt32BE(0),w);assert.equal(data.readUInt32BE(4),h);assert.deepEqual([...data.subarray(8)],[8,0,0,0,0]);header=true;}
  else if(type==="IDAT"){assert.ok(header&&!end);assert.ok(n<=65536);parts.push(data);}
  else if(type==="IEND"){assert.equal(n,0);assert.equal(i+n+12,bytes.length);end=true;}
  else assert.fail("Unexpected chunk "+type);
  i+=n+12;
 }
 assert.ok(header&&end&&parts.length);
 const raw=inflateSync(Buffer.concat(parts));assert.equal(raw.length,(w+1)*h);
 for(let y=0;y<h;y++){assert.equal(raw[y*(w+1)],0);assert.deepEqual(raw.subarray(y*(w+1)+1,(y+1)*(w+1)),Buffer.from(expected.subarray(y*w,(y+1)*w)));}
}
test("5: independent zlib/CRC validation and exact parity over full and partial blocks",async()=>{
 for(const [w,h] of [[1,1],[17,13],[1000,127],[3072,43],[16384,7]])for(const kind of ["shadowed","noise","uniform"]){
  const {pixels}=makeFixture({kind,width:w,height:h,seed:42}),opts={radius:15,k:.2,R:128,budgetBytes},plan=planBlockStream(w,h);
  const expected=(await run(ctx=>sauvolaRolling(pixels,w,h,ctx,opts))).output;
  const a=await run(ctx=>pipeline("4E",pixels,w,h,ctx,opts));
  const b=await run(ctx=>blockPipeline(pixels,w,h,ctx,opts),plan.trackedBytes);
  assert.deepEqual(await unpackPng(a.output.blob,w,h),expected);
  await verifyPng(b.output.blob,w,h,expected);
  assert.equal(b.peakTrackedBytes,plan.trackedBytes);
 }
});
test("5: exact budget, abort, monotonic progress, retry and owned blocks",async()=>{
 const w=1000,h=127,pixels=new Uint8Array(w*h).map((_,i)=>i%256),plan=planBlockStream(w,h),opts={radius:15,k:.2,R:128,budgetBytes:plan.trackedBytes};
 await assert.rejects(run(ctx=>blockPipeline(pixels,w,h,ctx,opts),plan.trackedBytes-1),/budget/i);
 await assert.rejects(run(ctx=>blockPipeline(pixels,w,h,ctx,{...opts,budgetBytes:plan.trackedBytes-1})),/budget/i);
 const runtime=createRuntime({budgetBytes:plan.trackedBytes}),controller=new AbortController();
 await assert.rejects(runtime.run(ctx=>blockPipeline(pixels,w,h,ctx,opts),{signal:controller.signal,onProgress:()=>controller.abort()}));
 const progress=[];
 const retry=await runtime.run(ctx=>blockPipeline(pixels,w,h,ctx,opts),{onProgress:v=>progress.push(v)});
 assert.equal(progress.at(-1),1);assert.ok(progress.every((v,i)=>i===0||v>=progress[i-1]));assert.equal(retry.peakTrackedBytes,plan.trackedBytes);
 await runtime.run(async ctx=>{const iterator=sauvolaPngBlocks(pixels,w,h,ctx,opts);try{const first=await iterator.next(),copy=first.value.slice(),second=await iterator.next();assert.notEqual(first.value.buffer,second.value.buffer);assert.deepEqual(first.value,copy);}finally{await iterator.return();}});
 const pre=new AbortController();pre.abort();await assert.rejects(runtime.run(ctx=>blockPipeline(pixels,w,h,ctx,opts),{signal:pre.signal}));
});
test("5: reject malformed, missing and surplus blocks",async()=>{
 for(const blocks of [
  (async function*(){})(),
  (async function*(){yield new Uint8Array(2);})(),
  (async function*(){yield Uint8Array.of(1,0,0);})(),
  (async function*(){yield new Uint8Array(3);yield new Uint8Array(3);})()
 ])await assert.rejects(encodeGrayscaleBlocksPng(blocks,2,1));
});
