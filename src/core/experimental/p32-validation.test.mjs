import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createRuntime} from '../runtime.js';
import {scan,compareScans} from '../../../scan-lab/engine.js';
import {createPipelineRuntime} from './pipeline-runtime.mjs';
import {createP32Driver} from './p32-driver.mjs';
import {memoryBackend} from './temp-store.mjs';
const MiB=1048576;
const config={budgetBytes:64*MiB,scratchBytes:MiB,storageBytes:8*MiB,chunkBytes:65536,backendFactory:memoryBackend,workerFactory:()=>new Worker(new URL('./p32-node-worker.mjs',import.meta.url))};
const runtime=createPipelineRuntime(config);
const sink=()=>{let blob;const parts=[];return {write(c){parts.push(c);},commit(){blob=new Blob(parts,{type:'image/png'});parts.length=0;},rollback(){parts.length=0;},get blob(){return blob;}};};
test('P32 worker snapshots Buffer subviews without detaching or altering input',async()=>{
 const w=47,h=33,back=Buffer.alloc(w*h+21,123),gray=back.subarray(7,7+w*h);let seed=42;for(let i=0;i<gray.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;gray[i]=seed>>>24;}const before=Buffer.from(back);
 for(const mode of ['direct','worker','auto']){const s=sink(),r=await runtime.runJob({items:[{gray,w,h}],driver:createP32Driver({mode,interactive:mode==='auto'}),sink:s});const original=await createRuntime().run(ctx=>scan(gray,w,h,ctx,{},'P32'));assert.equal((await compareScans(original.output.blob,s.blob,w,h,1,1)).mismatchedPixels,0);assert.deepEqual(back,before);assert.equal(r.remainingReservedBytes,0);}
});
test('pre-abort, invalid raster and oversize admission',async()=>{const a=new AbortController();a.abort();await assert.rejects(runtime.runJob({items:[],driver:createP32Driver(),sink:sink(),signal:a.signal}),{name:'AbortError'});await assert.rejects(runtime.runJob({items:[{gray:new Uint8Array(8),w:3,h:3}],driver:createP32Driver(),sink:sink()}),RangeError);const limited=createPipelineRuntime({...config,budgetBytes:10*MiB});await assert.rejects(limited.runJob({items:[{gray:new Uint8Array(1024*1024),w:1024,h:1024}],driver:createP32Driver({mode:'worker'}),sink:sink()}),RangeError);assert.equal(limited.stats().active,false);});
