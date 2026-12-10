// C27 audit: same workload, process, route and checksum; no physical memory claim.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {cpus,platform,arch} from 'node:os';
import {createUnifiedCore} from './unified-core.mjs';
import {createBudget} from './bounded-runtime.mjs';
import {createTempStore,memoryBackend} from './temp-store.mjs';
if(!process.argv[2])throw Error('Pass C26 experimental source directory');
const ref=resolve(process.argv[2]);const old=await import(pathToFileURL(join(ref,'unified-core.mjs'))),oldStorage=await import(pathToFileURL(join(ref,'temp-store.mjs')));
const count=2048,items=Array.from({length:count},(_,i)=>i),capacity={memoryBytes:64*1048576,tempBytes:16*1048576,workerSlots:4,cpuSlots:4},resources={memoryBytes:16384,tempBytes:4096,cpuSlots:1};
const routes=['direct','bounded','scheduler'],variants=['c26','c27','c27-transaction'];
const configs=routes.flatMap(route=>variants.map(variant=>({route,variant})));
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
async function sample(kind,{route,variant}){
 const reference=variant==='c26',tx=variant==='c27-transaction',factory=reference?old.createUnifiedCore:createUnifiedCore,storage=reference?oldStorage:{createTempStore,memoryBackend};
 const core=factory({capacity,maxActive:4,maxPending:64});let sum=0,commits=0;
 const t=performance.now();
 const result=await core.runBatch({items,resources,policy:{mode:route,interactive:false,allowDirect:true},driver:{resources:()=>resources,cleanup(){},async run(i){if(kind==='tiny')return i+1;const b=createBudget(16384),s=storage.createTempStore({budget:b,backend:storage.memoryBackend(),maxBytes:4096,chunkBytes:1024});try{const data=new Uint8Array(4096).fill(i%251);await s.put('x',Array.from({length:4},(_,k)=>data.subarray(k*1024,(k+1)*1024)));let v=0;await s.read('x',c=>{for(const x of c)v+=x;});assert.equal(v,4096*(i%251));return i+1;}finally{await s.close();assert.equal(b.used,0);b.close();}}},...(tx?{transaction:{resources:{memoryBytes:4096},stage:v=>{sum+=v;},commit(){commits++;},rollback(){assert.fail('unexpected rollback');}}}:{onResult:v=>{sum+=v;}})});
 assert.equal(result.completed,count);assert.equal(sum,count*(count+1)/2);assert.equal(commits,tx?1:0);await core.close();assert.equal(core.stats().ledger.outstanding,0);return performance.now()-t;
}
const results=[];for(const kind of ['tiny','staged-4KiB']){for(const c of configs)await sample(kind,c);const samples=configs.map(()=>[]);for(let i=0;i<7;i++)for(let j=0;j<configs.length;j++){const n=(i+j)%configs.length;samples[n].push(await sample(kind,configs[n]));}for(let i=0;i<configs.length;i++)results.push({kind,...configs[i],tasks:count,medianMs:median(samples[i]),samplesMs:samples[i]});}
console.log(JSON.stringify({node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model,method:'Seven rotated trials, one warmup, 2048 tasks each. C26 and C27 no transaction have equivalent callbacks; C27 transaction stages scalar checksums with 4 KiB logical output reservation. No actual filesystem commit or worker startup timed.',results},null,2));
