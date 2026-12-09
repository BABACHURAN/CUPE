import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {writeFileSync,appendFileSync,readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {processDocument} from './scanner-pipeline.mjs';
import {processDocumentLowMemory} from './scanner-low-memory.mjs';
import {modes,fixture} from './r16-fixture.mjs';
import {compareScans} from '../../../../scan-lab/engine.js';
async function cell(w,h,mode,version){
 const d=fixture(w,h,'color'),q=[[Math.ceil(w*.1),Math.ceil(h*.1)],[Math.ceil(w*.9)-1,Math.ceil(h*.12)],[Math.ceil(w*.88)-1,Math.ceil(h*.9)-1],[Math.ceil(w*.08),Math.ceil(h*.88)-1]];
 const fn=version==='R15'?processDocument:processDocumentLowMemory,start=performance.now(),r=await fn(d,w,h,q,mode,{confirmed:true}),ms=performance.now()-start,rssPeakKiB=process.resourceUsage().maxRSS;
 const output=r.png??r.pixels,digest=createHash('sha256').update(output).digest('hex');let comparedPixels=0;
 // Outside measured interval and memory reading; compare all samples, not only hashes.
 if(version==='R16') {const baseline=await processDocument(d,w,h,q,mode,{confirmed:true});assert.equal(r.width,baseline.width);assert.equal(r.height,baseline.height);assert.equal(r.channels,baseline.channels);
  if(mode==='p32')assert.equal((await compareScans(new Blob([baseline.png]),new Blob([r.png]),r.width,r.height,1,1)).mismatchedPixels,0);else assert.deepEqual(r.pixels,baseline.pixels);comparedPixels=r.width*r.height;}
 return {w,h,mode,version,ms,rssPeakKiB,estimatedBytes:r.estimatedBytes,width:r.width,height:r.height,outputBytes:output.length,digest,comparedPixels};
}
if(process.argv[2]==='cell'){const [w,h,mode,version]=process.argv.slice(3);console.log(JSON.stringify(await cell(+w,+h,mode,version)));}
else {
 const [path='r16-results.jsonl',W='1000',H='1000',limit='60']=process.argv.slice(2),w=+W,h=+H;
 if(!existsSync(path))writeFileSync(path,'');
 const rows=readFileSync(path,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse),hashes=new Map(),done=new Set();
 for(const row of rows){assert.equal(row.w,w);assert.equal(row.h,h);if(hashes.has(row.mode))assert.equal(row.digest,hashes.get(row.mode));else hashes.set(row.mode,row.digest);done.add([row.repeat,row.mode,row.version].join(':'));}
 let added=0;
 outer:for(let repeat=0;repeat<3;repeat++)for(let i=0;i<modes.length;i++){
  const mode=modes[(i+repeat)%modes.length];
  for(const version of (repeat%2?['R16','R15']:['R15','R16'])){
   const key=[repeat+1,mode,version].join(':');if(done.has(key))continue;if(added>=+limit)break outer;
   const r=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'cell',String(w),String(h),mode,version],{encoding:'utf8',timeout:60000});
   if(r.status!==0)throw Error(r.stderr||String(r.error));const row=JSON.parse(r.stdout);
   if(hashes.has(mode))assert.equal(row.digest,hashes.get(mode));else hashes.set(mode,row.digest);
   appendFileSync(path,JSON.stringify({...row,repeat:repeat+1})+'\n');added++;console.log(w,h,mode,version,repeat+1,row.ms.toFixed(2),row.rssPeakKiB);
  }
 }
}
