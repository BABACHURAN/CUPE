import {performance} from 'node:perf_hooks';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
// Optional exact baseline file for offline archives; default is the Core branch base commit.
const baselineSource=process.argv[2]?readFileSync(process.argv[2]):execFileSync('git',['show','038f6c8eeab3cdf84b7d485dfa484ac867d72b20:src/core/experimental/temp-store.mjs']);
const {memoryBackend:baseline}=await import('data:text/javascript;base64,'+baselineSource.toString('base64'));
import {memoryBackend as indexed} from './temp-store.mjs';
const rows=[];const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
for(const [size,chunkBytes] of [[8*1048576,262144],[32*1048576,262144],[32*1048576,8192]]){
 const source=new Uint8Array(chunkBytes);for(let i=0;i<source.length;i++)source[i]=i%251;
 for(const [name,factory] of [['baseline',baseline],['indexed',indexed]]){
  const writeMs=[],readMs=[];let checksum=0;
  for(let repeat=0;repeat<6;repeat++){
   const b=factory(),w=await b.open('bench');let t=performance.now();for(let i=0;i<size;i+=chunkBytes)await w.write(source);await w.close();const wt=performance.now()-t;t=performance.now();let sum=0;
   for(let i=0;i<size;i+=chunkBytes){const r=await b.read('bench',i,chunkBytes);if(r.length!==chunkBytes||r[0]!==source[0]||r[chunkBytes-1]!==source[chunkBytes-1])throw Error('read mismatch');sum+=r[0]+r[chunkBytes-1];}
   const rt=performance.now()-t;await b.close();if(repeat){writeMs.push(wt);readMs.push(rt);}checksum=sum;
  }
  rows.push({size,chunkBytes,chunks:size/chunkBytes,variant:name,writeMedianMs:+median(writeMs).toFixed(3),readMedianMs:+median(readMs).toFixed(3),readMs,writeMs,checksum});
 }
}
console.log(JSON.stringify({environment:{node:process.version,platform:process.platform,arch:process.arch},method:'Memory backend only; one warmup and five measured iterations per variant; medians; sequential fixed-size reads; no physical RAM claims.',rows},null,2));
