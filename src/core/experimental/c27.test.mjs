import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rename,rm,access,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createUnifiedCore} from './unified-core.mjs';
import {createBudget} from './bounded-runtime.mjs';
import {createTempStore,memoryBackend} from './temp-store.mjs';
const capacity={memoryBytes:64,tempBytes:64,workerSlots:2,cpuSlots:4};
const fixed={memoryBytes:16,tempBytes:8,cpuSlots:1};
const resources={memoryBytes:16,tempBytes:16};
const make=()=>createUnifiedCore({capacity,maxActive:4,maxPending:8});
const policy=mode=>({mode,interactive:false,allowDirect:true});
const driver={run:x=>x,cleanup(){},resources:()=>fixed};
const zero=c=>{assert.equal(c.stats().ledger.outstanding,0);assert.equal(c.stats().quarantined,0);assert.equal(c.stats().scheduler,null);};
function transaction(){const staged=[];let commits=0,rollbacks=0;return {resources,stage(v){staged.push(v);},commit(){commits++;},rollback(){rollbacks++;staged.length=0;},stats(){return {staged,commits,rollbacks};}};}
for(const mode of ['direct','bounded','scheduler'])test(mode+' commits only after all stages and task cleanup; transaction resource partition',async()=>{
 const c=make(),tx=transaction(),clean=new Set();let peak=0,active=0;
 const r=await c.runBatch({items:[1,2,3,4,5,6],driver:{...driver,async run(i){active++;peak=Math.max(peak,active);await new Promise(r=>setImmediate(r));active--;return i;},cleanup(i){clean.add(i);}},resources:fixed,policy:policy(mode),transaction:{...tx,stage(i){assert.ok(clean.has(i));tx.stage(i);},commit(){assert.equal(clean.size,6);assert.equal(tx.stats().staged.length,6);tx.commit();}}});
 assert.equal(r.transaction,'committed');assert.equal(r.completed,6);assert.equal(tx.stats().commits,1);assert.equal(tx.stats().rollbacks,0);assert.ok(peak<=(mode==='direct'?1:3));zero(c);await c.close();
});
for(const mode of ['direct','bounded','scheduler'])test(mode+' stage fault rolls back prior writes and allows another batch',async()=>{
 const c=make(),tx=transaction();await assert.rejects(c.runBatch({items:[1,2,3,4,5],driver,resources:fixed,policy:policy(mode),transaction:{...tx,stage(v){tx.stage(v);if(v===3)throw Error('stage fault');}}}),/stage fault/);
 assert.deepEqual(tx.stats(),{staged:[],commits:0,rollbacks:1});zero(c);assert.equal((await c.runBatch({items:[1],driver,resources:fixed,policy:policy(mode)})).completed,1);await c.close();
});
for(const mode of ['bounded','scheduler'])test(mode+' cleanup failure defers rollback until resource owner drains',async()=>{
 const c=make(),tx=transaction();let live=true,calls=0;const bad={...driver,cleanup(){if(++calls<2)throw Error('cleanup fault');live=false;}};
 await assert.rejects(c.runBatch({items:[1],driver:bad,resources:fixed,policy:policy(mode),transaction:{...tx,rollback(){assert.equal(live,false);tx.rollback();}}}),AggregateError);
 assert.equal(c.stats().transactionPending,true);assert.ok(c.stats().ledger.used.memoryBytes>=16);assert.equal(tx.stats().rollbacks,0);await c.close();assert.equal(tx.stats().rollbacks,1);zero(c);
});
test('transaction failure retains lease until retry-safe rollback succeeds',async()=>{
 const c=make(),tx=transaction();let tries=0;await assert.rejects(c.runBatch({items:[1],driver,resources:fixed,policy:policy('bounded'),transaction:{...tx,commit(){throw Error('commit fault');},rollback(){if(++tries<3)throw Error('rollback fault');tx.rollback();}}}),AggregateError);
 assert.equal(c.stats().ledger.used.memoryBytes,16);assert.equal(c.stats().transactionPending,true);assert.equal(c.stats().last.transaction,'rollback-failed');await assert.rejects(c.runBatch({items:[],driver,resources:fixed,policy:policy('bounded')}),/quarantined/);await assert.rejects(c.close(),AggregateError);assert.equal(c.stats().ledger.used.memoryBytes,16);await c.close();zero(c);
});
test('scheduler live stats expose active child ledger and reduced capacity',async()=>{
 const c=make(),tx=transaction();let started,release;const ready=new Promise(r=>started=r),gate=new Promise(r=>release=r);const p=c.runBatch({items:[1],driver:{...driver,async run(){started();await gate;return 1;}},policy:policy('scheduler'),transaction:tx});await ready;const s=c.stats();assert.equal(s.ledger.used.memoryBytes,16);assert.equal(s.scheduler.ledger.capacity.memoryBytes,48);assert.equal(s.scheduler.ledger.used.memoryBytes,16);release();await p;zero(c);await c.close();
});
test('pre-abort or invalid transaction does not take ownership',async()=>{
 const c=make(),tx=transaction(),a=new AbortController();a.abort();await assert.rejects(c.runBatch({items:[1],driver,resources:fixed,policy:policy('bounded'),transaction:tx,signal:a.signal}),{name:'AbortError'});await assert.rejects(c.runBatch({items:[1],driver,resources:fixed,policy:policy('bounded'),transaction:tx,onResult(){} }),/exclusive/);await assert.rejects(c.runBatch({items:[1],driver,resources:fixed,policy:policy('bounded'),transaction:{...tx,resources:{memoryBytes:64}}}),/capacity/);assert.deepEqual(tx.stats(),{staged:[],commits:0,rollbacks:0});zero(c);await c.close();
});
test('abort during staging rolls back; abort after commit starts waits for publication',async()=>{
 const c=make(),tx=transaction(),a=new AbortController();await assert.rejects(c.runBatch({items:[1],driver,resources:fixed,policy:policy('bounded'),signal:a.signal,transaction:{...tx,stage(v){tx.stage(v);a.abort();}}}),{name:'AbortError'});assert.equal(tx.stats().rollbacks,1);let entered,release;const ready=new Promise(r=>entered=r),gate=new Promise(r=>release=r);const t=transaction();const p=c.runBatch({items:[1],driver,resources:fixed,policy:policy('bounded'),transaction:{...t,async commit(){entered();await gate;t.commit();}}});await ready;const closed=c.close();release();assert.equal((await p).transaction,'committed');await closed;assert.equal(t.stats().rollbacks,0);zero(c);
});
test('real file transaction: failure preserves existing output, success publishes verified bytes',async()=>{
 const root=await mkdtemp(join(tmpdir(),'cupe-c27-'));try{const path=join(root,'result.txt'),scratch=join(root,'scratch');await writeFile(path,'previous');const c=make();const createTx=(fail)=>({resources,async stage(v){await writeFile(scratch,String(v));if(fail)throw Error('disk-stage-fault');},async commit(){assert.equal(await readFile(path,'utf8'),'previous');await rename(scratch,path);},async rollback(){await rm(scratch,{force:true});}});
 await assert.rejects(c.runBatch({items:[123],driver,resources:fixed,policy:policy('bounded'),transaction:createTx(true)}),/disk-stage-fault/);assert.equal(await readFile(path,'utf8'),'previous');await assert.rejects(access(scratch));await c.runBatch({items:[456],driver,resources:fixed,policy:policy('bounded'),transaction:createTx(false)});assert.equal(await readFile(path,'utf8'),'456');assert.deepEqual(await readdir(root),['result.txt']);await c.close();}finally{await rm(root,{recursive:true,force:true});}
});
test('partial write + writer abort fault retains memory and retries before deleting storage',async()=>{
 const b=createBudget(32),backend=memoryBackend(),open=backend.open,close=backend.close;let aborts=0,closes=0;backend.open=async n=>{const w=await open(n);return {...w,async write(c){await w.write(c);throw Error('partial write');},async abort(){if(++aborts<3)throw Error('abort fault');await w.abort();}};};backend.close=async()=>{closes++;await close();};const s=createTempStore({budget:b,backend,chunkBytes:8});
 await assert.rejects(s.put('a',[new Uint8Array(8)]),e=>e instanceof AggregateError&&e.errors[0].message==='partial write'&&e.errors[1].message==='abort fault');assert.equal(b.used,8);assert.equal(s.stats().poisoned,true);assert.equal(s.stats().files,1);await assert.rejects(s.close(),/abort fault/);assert.equal(b.used,8);assert.equal(closes,0);await s.close();assert.equal(b.used,0);assert.equal(s.stats().files,0);assert.equal(closes,1);
});
test('cancellation after successful writer close deletes staging without aborting closed writer',async()=>{
 const b=createBudget(32),backend=memoryBackend(),open=backend.open,a=new AbortController();let aborts=0;
 backend.open=async n=>{const w=await open(n);return {...w,async close(){await w.close();a.abort();},async abort(){aborts++;throw Error('already closed writer');}};};const s=createTempStore({budget:b,backend,chunkBytes:8});
 await assert.rejects(s.put('a',[new Uint8Array(8)],{signal:a.signal}),{name:'AbortError'});assert.equal(aborts,0);assert.equal(b.used,0);assert.equal(s.stats().poisoned,false);assert.equal(s.stats().files,0);await s.close();
});
