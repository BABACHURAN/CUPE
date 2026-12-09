import {createHash} from 'node:crypto';import {performance} from 'node:perf_hooks';import {createBudget} from './bounded-runtime.mjs';import {createTempStore,memoryBackend} from './temp-store.mjs';import {diskBackend} from './node-storage.mjs';
const MiB=1024*1024,chunkBytes=256*1024,results=[];
for(const size of [32,128])for(let repeat=0;repeat<3;repeat++)for(const mode of (repeat%2?['disk','memory']:['memory','disk'])){
 const budget=createBudget(160*MiB),backend=mode==='memory'?memoryBackend():await diskBackend(),s=createTempStore({budget,backend,maxBytes:128*MiB,chunkBytes});const source=new Uint8Array(chunkBytes);for(let i=0;i<source.length;i++)source[i]=(i*31+17)&255;
 const expected=createHash('sha256');function* chunks(){for(let i=0;i<size*MiB/chunkBytes;i++){expected.update(source);yield source;}}
 const actual=createHash('sha256');const start=performance.now();let writeMs,readMs,checksum;
 try{await s.put('work.bin',chunks());writeMs=performance.now()-start;await s.read('work.bin',c=>actual.update(c));readMs=performance.now()-start-writeMs;checksum=actual.digest('hex');if(checksum!==expected.digest('hex'))throw Error('hash mismatch');}finally{await s.close();}
 results.push({sizeMiB:size,repeat,mode,writeMs,readMs,totalMs:performance.now()-start,peakTrackedBytes:budget.peak,remainingBytes:budget.used,remainingFiles:s.stats().files,checksum});
}
console.log(JSON.stringify({node:process.version,chunkBytes,results},null,2));
