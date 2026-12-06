import test from "node:test";
import assert from "node:assert/strict";
import {inspectHeader,inspectImage,planDecode,HEADER_LIMIT,snapshotImage,MAX_ENCODED_BYTES} from "../src/image/inspect.js";
const M=1048576;
function png(w,h){
 const a=new Uint8Array(24);a.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);const d=new DataView(a.buffer);d.setUint32(16,w);d.setUint32(20,h);return a;
}
function jpeg(w,h){return Uint8Array.of(255,216,255,225,0,4,0,0,255,192,0,11,8,h>>8,h&255,w>>8,w&255,1,1,17,0);}
function webp(kind,w,h){
 const a=new Uint8Array(30),d=new DataView(a.buffer);
 const put=(i,s)=>a.set([...s].map(c=>c.charCodeAt(0)),i);
 put(0,"RIFF");d.setUint32(4,22,true);put(8,"WEBP");put(12,kind);d.setUint32(16,10,true);
 if(kind==="VP8X"){for(let i=0;i<3;i++){a[24+i]=((w-1)>>(8*i))&255;a[27+i]=((h-1)>>(8*i))&255;}}
 if(kind==="VP8L"){a[20]=47;d.setUint32(21,(w-1)|((h-1)<<14),true);}
 if(kind==="VP8 "){a.set([157,1,42],23);d.setUint16(26,w,true);d.setUint16(28,h,true);}
 return a;
}
test("inspect PNG JPEG and all three WebP headers",()=>{
 assert.deepEqual(inspectHeader(png(4000,3000)),{format:"png",width:4000,height:3000});
 assert.deepEqual(inspectHeader(jpeg(4032,3024)),{format:"jpeg",width:4032,height:3024});
 for(const kind of ["VP8X","VP8L","VP8 "])assert.deepEqual(inspectHeader(webp(kind,4032,3024)),{format:"webp",width:4032,height:3024});
});
test("reject malformed or unsupported headers",()=>{
 for(const a of [new Uint8Array(10),png(0,5),jpeg(4,5).subarray(0,12),Uint8Array.of(255,216,255,225,0,1)])assert.throws(()=>inspectHeader(a));
 const animated=webp("VP8X",10,10);animated[20]=2;assert.throws(()=>inspectHeader(animated),/Animated/);
});
test("inspection reads only bounded prefix",async()=>{
 let read=false;
 const mock={slice(start,end){assert.equal(start,0);assert.equal(end,HEADER_LIMIT);read=true;return new Blob([png(12,34)]);}};
 assert.deepEqual(await inspectImage(mock),{format:"png",width:12,height:34});assert.ok(read);
});
test("decode budget allows over 12 MP explicitly and rejects unsafe estimates",()=>{
 const p=planDecode(4032,3024,128*M);assert.ok(p.pixels>12000000);assert.ok(p.estimatedBytes<=128*M);
 assert.throws(()=>planDecode(4032,3024,64*M),/exceeds/);
 assert.deepEqual(planDecode(4032,3024,128*M),planDecode(3024,4032,128*M));
 assert.throws(()=>planDecode(20000,10,384*M),/side/);
 assert.throws(()=>planDecode(4000,3000,0),/budget/);
 assert.throws(()=>planDecode(0,3000,128*M),/dimensions/);
});

test("snapshot reads source once and survives revoked source access",async()=>{
 const data=png(1080,2408),source={size:data.length,async arrayBuffer(){if(this.reads++)throw new Error("revoked");return data.slice().buffer;},reads:0,slice(){throw Error("source slice forbidden");}};
 const snap=await snapshotImage(source);
 assert.equal(source.reads,1);assert.equal(snap.width,1080);assert.equal(snap.height,2408);assert.equal(snap.blob.type,"image/png");
 for(let i=0;i<2;i++)assert.deepEqual(new Uint8Array(await snap.blob.arrayBuffer()),data);
});
test("snapshot rejects unreadable and oversized files",async()=>{
 await assert.rejects(snapshotImage({size:12,async arrayBuffer(){throw new DOMException("revoked","NotReadableError");}}),/File read failed/);
 await assert.rejects(snapshotImage({size:MAX_ENCODED_BYTES+1,async arrayBuffer(){throw Error("must not read");}}),/snapshot limit/);
 await assert.rejects(snapshotImage({size:24,async arrayBuffer(){return new ArrayBuffer(12);}}),/Incomplete/);
});
test("retained encoded file bytes count toward decode estimate",()=>{
 const base=planDecode(1080,2408,128*M),withFile=planDecode(1080,2408,128*M,2*M);
 assert.equal(withFile.estimatedBytes-base.estimatedBytes,2*M);
 assert.throws(()=>planDecode(1080,2408,base.estimatedBytes,1),/exceeds/);
});
