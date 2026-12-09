import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir,writeFile,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Worker} from 'node:worker_threads';
import {createPipelineRuntime} from './pipeline-runtime.mjs';
import {createRasterDriver} from './pipeline-kernels.mjs';
import {diskBackend} from './node-storage.mjs';
import {superviseJob} from './supervised-job.mjs';
const script=fileURLToPath(new URL('./supervised-fixture.mjs',import.meta.url));
const factory=()=>new Worker(new URL('./pipeline-worker.mjs',import.meta.url));
const config={budgetBytes:1048576,scratchBytes:65536,storageBytes:65536,chunkBytes:4096,workerFactory:factory};
const item={width:128,height:128,seed:7};
test('real child SIGKILL, timeout and successful restart; unrelated files preserved',async()=>{
 const parent=await mkdtemp(join(tmpdir(),'cupe-test-'));try{
 await writeFile(join(parent,'keep'),'unrelated');
 for(let i=0;i<3;i++){const r=await superviseJob({script,parent,args:['crash']});assert.equal(r.status,'crashed');assert.equal(r.exit.signal,'SIGKILL');assert.ok(r.entriesBeforeCleanup.includes('partial.bin'));assert.ok(r.entriesBeforeCleanup.some(n=>n.startsWith('cupe-job-')));assert.equal(r.report,null);await assert.rejects(access(r.scope));}
 const r=await superviseJob({script,parent,args:['hang'],timeoutMs:1000});assert.equal(r.status,'timeout');assert.equal(r.exit.signal,'SIGKILL');assert.equal(r.cleaned,true);
 const ok=await superviseJob({script,parent,args:['normal']});assert.deepEqual(ok.report,{written:16384,committed:true,remaining:0});assert.deepEqual(await readdir(parent),['keep']);
 }finally{await rm(parent,{recursive:true,force:true});}
});
test('supervisor pre-abort and active abort',async()=>{
 const parent=await mkdtemp(join(tmpdir(),'cupe-test-'));try{
 const a=new AbortController();a.abort();await assert.rejects(superviseJob({script,parent,signal:a.signal}),{name:'AbortError'});
 const b=new AbortController();const p=superviseJob({script,parent,args:['hang'],signal:b.signal});setTimeout(()=>b.abort(),200);const r=await p;assert.equal(r.status,'cancelled');assert.deepEqual(await readdir(parent),[]);
 }finally{await rm(parent,{recursive:true,force:true});}
});
test('30 cancellations at driver, verify and sink boundaries; restart and no disk leaks',async()=>{
 const parent=await mkdtemp(join(tmpdir(),'cupe-test-'));try{
 const runtime=createPipelineRuntime({...config,backendFactory:()=>diskBackend({parent})});
 for(let i=0;i<30;i++){
 const a=new AbortController(),d=createRasterDriver('threshold');let commits=0,rollbacks=0;
 const process=d.process,verify=d.verify;
 if(i%3===0)d.process=async(...args)=>{const out=await process(...args);a.abort();return out;};
 if(i%3===1)d.verify=(...args)=>{const ok=verify(...args);a.abort();return ok;};
 const sink={write(){if(i%3===2)a.abort();},commit(){commits++;},rollback(){rollbacks++;}};
 await assert.rejects(runtime.runJob({items:[item,item],driver:d,sink,signal:a.signal}),{name:'AbortError'});assert.equal(commits,0);assert.equal(rollbacks,1);assert.equal(runtime.stats().active,false);assert.equal(runtime.stats().poisoned,false);assert.deepEqual(await readdir(parent),[]);
 }
 const r=await runtime.runJob({items:[item],driver:createRasterDriver('resize'),sink:{write(){},commit(){},rollback(){assert.fail();}}});assert.equal(r.remainingReservedBytes,0);assert.equal(r.workers.live,0);
 }finally{await rm(parent,{recursive:true,force:true});}
});
test('20 in-flight worker cancellations followed by successful work',async()=>{
 const {createWorkerPool}=await import('./worker-pool.mjs');
 const p=createWorkerPool({factory:()=>new Worker(new URL('./worker-fixture.mjs',import.meta.url))});
 try{for(let i=0;i<20;i++){
  assert.equal(await p.run({buffer:new Uint8Array([1,2,3]).buffer}),69);
  const a=new AbortController(),pending=p.run({hang:true},{signal:a.signal});
  const rejected=assert.rejects(pending,{name:'AbortError'});await new Promise(r=>setTimeout(r,5));a.abort();await rejected;assert.equal(p.stats().live,0);
 }assert.equal(await p.run({buffer:new Uint8Array([1,2,3]).buffer}),69);}finally{await p.close();}
 assert.equal(p.stats().live,0);assert.equal(p.stats().spawned,21);
});
