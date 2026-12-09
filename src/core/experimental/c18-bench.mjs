import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {spawnSync} from 'node:child_process';
import {appendFileSync,writeFileSync} from 'node:fs';
import {access} from 'node:fs/promises';
import {createBudget} from './bounded-runtime.mjs';
import {createTempStore} from './temp-store.mjs';
import {diskBackend} from './node-storage.mjs';
import {createCandidateVault} from './artifact-stream.mjs';
const MiB=1048576,chunkBytes=256*1024;
const digest=b=>createHash('sha256').update(b).digest('hex');
function* chunks(size,id){const buf=new Uint8Array(chunkBytes).fill(id);for(let left=size;left;left-=Math.min(left,chunkBytes))yield buf.subarray(0,Math.min(left,chunkBytes));}
async function cell(mib,mode){const sizes=[1,.9,.8,.85].map(x=>Math.floor(mib*MiB*x)),start=performance.now();let best,peakTracked=0,storagePeak=0;
 if(mode==='disk-stream'){
  const backend=await diskBackend(),budget=createBudget(chunkBytes),store=createTempStore({budget,backend,chunkBytes,maxBytes:2*mib*MiB}),vault=createCandidateVault({store});
  for(const [id,size] of sizes.entries())await vault.offer(chunks(size,id+1),{label:id,verify:async({read,size})=>{let n=0;const h=createHash('sha256');await read(c=>{n+=c.length;h.update(c);});const ref=createHash('sha256');for(const c of chunks(size,id+1))ref.update(c);return n===size&&h.digest('hex')===ref.digest('hex');}});
  const hash=createHash('sha256');await vault.read(c=>hash.update(c));best={size:vault.best().size,digest:hash.digest('hex')};storagePeak=store.stats().peakBytes;await vault.close();assert.equal(budget.used,0);assert.equal(store.stats().files,0);await assert.rejects(access(backend.dir));peakTracked=budget.peak;
 }else{
  let winner,all=[];const budget=createBudget(4*mib*MiB);
  for(const [id,size] of sizes.entries()){const lease=budget.reserve(size),bytes=new Uint8Array(size);let at=0;for(const c of chunks(size,id+1)){bytes.set(c,at);at+=c.length;}const ref=createHash('sha256');for(const c of chunks(size,id+1))ref.update(c);assert.equal(digest(bytes),ref.digest('hex'));const entry={bytes,lease};if(mode==='simultaneous')all.push(entry);else if(!winner||size<winner.bytes.length){winner?.lease.release();winner=entry;}else lease.release();}
  if(mode==='simultaneous')winner=all.reduce((a,b)=>a.bytes.length<=b.bytes.length?a:b);best={size:winner.bytes.length,digest:digest(winner.bytes)};if(mode==='simultaneous')for(const a of all)a.lease.release();else winner.lease.release();assert.equal(budget.used,0);peakTracked=budget.peak;
 }
 return {mib,mode,ms:performance.now()-start,rssKiB:process.resourceUsage().maxRSS,peakTracked,storagePeak,...best};
}
if(process.argv[2]==='cell')console.log(JSON.stringify(await cell(+process.argv[3],process.argv[4])));
else{const path=process.argv[2]??'c18-results.jsonl';writeFileSync(path,'');for(const mib of [10,30,48,100]){let hash;const modes=['simultaneous','sequential','disk-stream'];for(let repeat=0;repeat<3;repeat++)for(let i=0;i<3;i++){const mode=modes[(i+repeat)%3],r=spawnSync(process.execPath,[new URL(import.meta.url).pathname,'cell',String(mib),mode],{encoding:'utf8',timeout:30000});if(r.status!==0)throw Error(r.stderr||String(r.error));const row=JSON.parse(r.stdout);if(hash)assert.equal(row.digest,hash);else hash=row.digest;assert.equal(row.size,Math.floor(mib*MiB*.8));appendFileSync(path,JSON.stringify({...row,repeat:repeat+1})+'\n');console.log(mib,mode,repeat+1,row.ms.toFixed(1),row.rssKiB);}}}
