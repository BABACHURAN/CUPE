import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createStagedBinaryPatch} from '../labs/combined/muse-v5107/src/pdf/v5/staged-binary-patch.js';
import {processByteBudgetedImages} from '../labs/combined/muse-v5107/src/pdf/v5/byte-budget-planner.js';
import {createProfiler} from '../labs/combined/muse-v5107/labs/performance/profile.js';
import {decodeFaxSamples} from '../labs/combined/muse-v5107/src/pdf/v5/mono-embedded.js';
import {inflateSync} from 'node:zlib';
const root='labs/combined/muse-v5107';
test('C19 browser module static dependency graph resolves from real entry point',()=>{
 const visited=new Set();function walk(file){if(visited.has(file))return;visited.add(file);const src=fs.readFileSync(file,'utf8');for(const m of src.matchAll(/^import[^\n]*?from\s*['"](\.[^'"]+)['"]/gm))walk(path.resolve(path.dirname(file),m[1]));}
 for(const f of ['labs/performance/lab.js','labs/pdf/image-worker.js','src/pdf/v5/sha256-worker.js'])walk(path.resolve(root,f));assert.ok(visited.size>15);
});
test('real mono codec returns job id and transferred bytes; legacy protocol remains valid',async()=>{
 const savedSelf=globalThis.self,savedPost=globalThis.postMessage;const messages=[];globalThis.self={};globalThis.postMessage=(message,transfers)=>messages.push({message,transfers});
 try{
  await import('../labs/combined/muse-v5107/labs/pdf/image-worker.js');
  const id='obj:4 0 R',w=256,h=256,raw=Uint8Array.from({length:w/8*h},(_,i)=>Math.floor(i/256)%2?255:0),dict={'/Type':'/XObject','/Subtype':'/Image','/Width':w,'/Height':h,'/BitsPerComponent':1,'/ColorSpace':'/DeviceGray','/Length':raw.length};const spec={id,w,h,c:1,bits:1,filter:null,dict};const header={jsonversion:2,pdfversion:'1.4'};
  await self.onmessage({data:{id:11,payload:{spec,binaryStream:{dict,bytes:raw.buffer},header,returnBinary:true}}});const a=messages.pop();assert.equal(a.message.id,11);assert.equal(a.message.ok,true);const bin=a.message.value.binary;assert.ok(bin);assert.equal(a.transfers[0],bin.bytes);const decoded=bin.dict['/Filter']==='/FlateDecode'?new Uint8Array(inflateSync(bin.bytes)):decodeFaxSamples(new Uint8Array(bin.bytes),{w,h,blackIs1:false});assert.deepEqual(decoded,raw);
  await self.onmessage({data:{spec,extracted:{qpdf:[header,{[id]:{stream:{dict,data:Buffer.from(raw).toString('base64')}}}]}}});const b=messages.pop().message;assert.equal(b.ok,true);assert.ok(b.object.stream.data);assert.equal(b.id,undefined);
  const tiny=new Uint8Array([0]);const td={...dict,'/Width':8,'/Height':1,'/Length':1};await self.onmessage({data:{id:12,payload:{spec:{...spec,w:8,h:1,dict:td},binaryStream:{dict:td,bytes:tiny.buffer},header,returnBinary:true}}});const c=messages.pop().message;assert.equal(c.id,12);assert.equal(c.value.decision.selected,'original');
 }finally{globalThis.self=savedSelf;globalThis.postMessage=savedPost;}
});
function fakeDir(){const files=new Map();return {files,async getFileHandle(name,{create=false}={}){if(!files.has(name)&&!create)throw Error('missing');return {async createWritable(){let data;return {async write(bytes){data=new Blob([bytes]);},async close(){files.set(name,data);},async abort(){}};},async getFile(){return files.get(name);}};},async removeEntry(name){files.delete(name);}};}
test('staged patch retains metadata, serializes concurrent admission, and returns Blob references',async()=>{
 const dir=fakeDir(),p=createStagedBinaryPatch(dir,{maxBytes:5,maxFiles:2});const dict={'/Subtype':'/Image'};
 const result=await Promise.allSettled([p.persist('obj:4 0 R',dict,Uint8Array.of(1,2,3)),p.persist('obj:5 0 R',dict,Uint8Array.of(4,5,6))]);assert.equal(result[0].status,'fulfilled');assert.equal(result[1].status,'rejected');assert.equal(p.stats().bytes,3);await p.persist('obj:6 0 R',dict,Uint8Array.of(4,5));const patch=await p.build({jsonversion:2,pdfversion:'1.4'});assert.equal(patch.totalDataBytes,5);assert.equal(patch.entriesCount,2);assert.equal(patch.datafileBlobs.length,2);assert.ok(patch.datafileBlobs.every(x=>x.data instanceof Blob));assert.equal(JSON.parse(patch.patchJson).qpdf[1]['obj:4 0 R'].stream.datafile,'/df/img_0.bin');assert.equal(patch.datafiles,undefined);await assert.rejects(p.persist('obj:7 0 R',dict,Uint8Array.of(1)),/budget/);
});
test('batch cancellation waits for other in-flight writes before returning',async()=>{
 const ctl=new AbortController();let release,started=false,finished=false;const gate=new Promise(r=>release=r);const batches=[{images:[{id:'a'},{id:'b'}],estimatedDecodedBytes:2}];
 const run=processByteBudgetedImages({batches,maxConcurrentWorkers:2,signal:ctl.signal,extractBatch:async()=>({}),encodeImage:async s=>{if(s.id==='a'){await Promise.resolve();ctl.abort();throw Error('cancel');}return {ok:true,dict:{},bytes:Uint8Array.of(1)};},persistStream:async()=>{started=true;await gate;finished=true;}});let settled=false;run.catch(()=>settled=true);await new Promise(r=>setImmediate(r));assert.equal(started,true);assert.equal(settled,false);release();await assert.rejects(run);assert.equal(finished,true);
});
test('profiler does not double-count concurrent wall coverage',async()=>{
 let t=0,releaseA,releaseB;const p=createProfiler(()=>t);const a=p.measure('A',()=>new Promise(r=>releaseA=r));t=3;const b=p.measure('B',()=>new Promise(r=>releaseB=r));t=7;releaseA();await a;t=10;releaseB();await b;const s=p.summary(12);assert.equal(s.measuredMs,10);assert.equal(s.sumStageMs,14);assert.equal(s.overlapMs,4);assert.equal(s.unattributedMs,2);
});
