import test from 'node:test';
import assert from 'node:assert/strict';
import {processDocument} from './scanner-pipeline.mjs';
import {processDocumentLowMemory} from './scanner-low-memory.mjs';
import {compareScans} from '../../../../scan-lab/engine.js';
import {modes,fixture} from './r16-fixture.mjs';
for(const [w,h,kind,q] of [[97,83,'color',[[0,0],[96,0],[96,82],[0,82]]],[173,159,'color',[[23,12],[160,27],[152,148],[8,137]]],[333,251,'document',[[20,14],[310,25],[300,234],[9,220]]]])for(const mode of modes)test(`${w}x${h} ${kind} ${mode} exact parity`,async()=>{
 const d=fixture(w,h,kind),before=d.slice(),a=await processDocument(d,w,h,q,mode,{confirmed:true}),b=await processDocumentLowMemory(d,w,h,q,mode,{confirmed:true});
 assert.equal(a.width,b.width);assert.equal(a.height,b.height);assert.equal(a.channels,b.channels);
 if(mode==='p32')assert.equal((await compareScans(new Blob([a.png]),new Blob([b.png]),a.width,a.height,1,1)).mismatchedPixels,0);
 else assert.deepEqual(b.pixels,a.pixels);
 assert.deepEqual(d,before);
});
test('reject invalid, unconfirmed and over-budget; cancellation and restart',async()=>{
 const w=512,h=512,d=fixture(w,h),q=[[0,0],[511,0],[511,511],[0,511]];
 await assert.rejects(processDocumentLowMemory(d,w,h,q,'original'),/Confirm/);
 await assert.rejects(processDocumentLowMemory(d,w,h,q,'bogus',{confirmed:true}),RangeError);
 await assert.rejects(processDocumentLowMemory(d,w,h,q,'original',{confirmed:true,budgetBytes:1}),RangeError);
 const a=new AbortController(),pending=processDocumentLowMemory(d,w,h,q,'fine-text',{confirmed:true,signal:a.signal});setTimeout(()=>a.abort(),0);await assert.rejects(pending,{name:'AbortError'});
 const r=await processDocumentLowMemory(d,w,h,q,'original',{confirmed:true});assert.deepEqual(r.pixels,d);
});
