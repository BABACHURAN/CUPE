import test from "node:test";
import assert from "node:assert/strict";
import {inflateSync} from "node:zlib";
import {makeFixture} from "./fixtures.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaReference,sauvolaRolling} from "../../src/image/sauvola.js";
import {optimizedPngBlocks,planOptimizedBlocks,packBinaryRow,createYieldController} from "./build51-sauvola.js";
import {optimizedPipeline,unpackBinaryPng,configs} from "./build51-runner.js";
import {unpackPng} from "./build4ce-runner.js";
const budgetBytes=64*1024*1024;
const run=(fn,budget=budgetBytes)=>createRuntime({budgetBytes:budget}).run(fn);
test("5.1: exact binary packing, clipping and extreme threshold parity",async()=>{
 let cases=0,compared=0;
 for(const [w,h] of [[1,1],[2,7],[7,9],[8,9],[9,13],[17,13],[33,33],[67,41]])for(const radius of [0,1,15,65535])for(const k of [0,.2,1])for(const R of [64,128,256,Number.MIN_VALUE,Number.MAX_VALUE])for(const kind of ["uniform","gradient","edge","noise","shadowed"]){
  const {pixels}=makeFixture({kind,width:w,height:h,seed:42}),opts={radius,k,R,yieldRows:h,budgetBytes,bitDepth:1,yieldMethod:"timer"},plan=planOptimizedBlocks(w,h,1);
  const expected=(await run(ctx=>sauvolaReference(pixels,w,h,ctx,opts))).output;
  const actual=await run(async ctx=>{const out=new Uint8Array(w*h);let y=0;for await(const block of optimizedPngBlocks(pixels,w,h,ctx,opts)){
    for(let j=0;j<block.length;j+=plan.rowBytes){assert.equal(block[j],0);for(let x=0;x<w;x++)out[y*w+x]=255*((block[j+1+(x>>>3)]>>>(7-(x&7)))&1);if(w%8)assert.equal(block[j+plan.rowBytes-1]&((1<<(8-w%8))-1),0);y++;}
   }assert.equal(y,h);return out;},plan.trackedBytes);
  assert.deepEqual(actual.output,expected,JSON.stringify({w,h,radius,k,R,kind}));assert.equal(actual.peakTrackedBytes,plan.trackedBytes);cases++;compared+=w*h;
 }
 console.log("BUILD51_PARITY "+JSON.stringify({cases,compared,mismatches:0}));
});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
async function verify(blob,w,h,depth,expected){
 const bytes=Buffer.from(await blob.arrayBuffer());assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);let i=8,header=false,end=false,parts=[];
 while(i<bytes.length){assert.ok(i+12<=bytes.length);const n=bytes.readUInt32BE(i),type=bytes.toString("ascii",i+4,i+8),data=bytes.subarray(i+8,i+8+n);assert.ok(i+n+12<=bytes.length);assert.equal(bytes.readUInt32BE(i+8+n),crc32(bytes.subarray(i+4,i+8+n)));
 if(type==="IHDR"){assert.equal(i,8);assert.equal(n,13);assert.equal(data.readUInt32BE(0),w);assert.equal(data.readUInt32BE(4),h);assert.deepEqual([...data.subarray(8)],[depth,0,0,0,0]);header=true;}
 else if(type==="IDAT"){assert.ok(header&&!end);assert.ok(n<=65536);parts.push(data);}
 else if(type==="IEND"){assert.equal(n,0);assert.equal(i+n+12,bytes.length);end=true;}else assert.fail(type);i+=n+12;}
 assert.ok(header&&end&&parts.length);
 const raw=inflateSync(Buffer.concat(parts)),stride=(depth===1?Math.ceil(w/8):w)+1;assert.equal(raw.length,stride*h);
 const out=new Uint8Array(w*h);
 for(let y=0;y<h;y++){assert.equal(raw[y*stride],0);for(let x=0;x<w;x++)out[y*w+x]=depth===1?((raw[y*stride+1+(x>>>3)]>>>(7-(x&7)))&1)*255:raw[y*stride+x+1];if(depth===1&&w%8)assert.equal(raw[(y+1)*stride-1]&((1<<(8-w%8))-1),0);}
 assert.deepEqual(out,expected);
}
test("5.1: independent CRC and zlib checks across all candidate configurations",async()=>{
 for(const [w,h] of [[1,1],[17,13],[1000,127],[3072,181],[16383,7]])for(const kind of ["shadowed","noise","uniform"]){
 const {pixels}=makeFixture({kind,width:w,height:h,seed:42}),opts={radius:15,k:.2,R:128,budgetBytes},expected=(await run(ctx=>sauvolaRolling(pixels,w,h,ctx,opts))).output;
 for(const config of Object.values(configs)){
 const plan=planOptimizedBlocks(w,h,config.bitDepth),actual=await run(ctx=>optimizedPipeline(pixels,w,h,ctx,{...opts,...config}),plan.trackedBytes);
 assert.equal(actual.peakTrackedBytes,plan.trackedBytes);await verify(actual.output.blob,w,h,config.bitDepth,expected);
 }
 }
});
test("5.1: scheduler diagnostics, cancellation, exact budget and retry",async()=>{
 const w=1000,h=129,pixels=new Uint8Array(w*h).map((_,i)=>i%256),plan=planOptimizedBlocks(w,h,1);
 for(const method of ["timer","message","auto"]){
 const metrics={},opts={radius:15,k:.2,R:128,budgetBytes:plan.trackedBytes,bitDepth:1,yieldRows:16,yieldMethod:method,metrics};
 const runtime=createRuntime({budgetBytes:plan.trackedBytes}),controller=new AbortController();
 await assert.rejects(run(ctx=>optimizedPipeline(pixels,w,h,ctx,opts),plan.trackedBytes-1),/budget/i);
 await assert.rejects(runtime.run(ctx=>optimizedPipeline(pixels,w,h,ctx,opts),{signal:controller.signal,onProgress:()=>controller.abort()}));
 const progress=[],r=await runtime.run(ctx=>optimizedPipeline(pixels,w,h,ctx,opts),{onProgress:v=>progress.push(v)});
 assert.equal(r.peakTrackedBytes,plan.trackedBytes);assert.equal(metrics.yields,8);assert.ok(metrics.yieldWaitMs>=0);assert.equal(progress.at(-1),1);assert.ok(progress.every((v,i)=>i===0||v>=progress[i-1]));
 assert.equal((await unpackBinaryPng(r.output.blob,w,h)).length,w*h);
 }
});
test("5.1: every possible binary byte and odd-width tail",()=>{
 for(let b=0;b<256;b++){const row=Uint8Array.from({length:8},(_,i)=>255*((b>>>(7-i))&1)),raw=new Uint8Array(2);packBinaryRow(row,raw,1);assert.equal(raw[1],b);}
 for(let n=1;n<8;n++){const raw=new Uint8Array(1);packBinaryRow(new Uint8Array(n).fill(255),raw,0);assert.equal(raw[0],256-(1<<(8-n)));}
});
