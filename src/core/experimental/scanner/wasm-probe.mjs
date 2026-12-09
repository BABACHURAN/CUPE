import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {packBinaryRow} from '../../../../benchmarks/competitive/build51-sauvola.js';
const results=[];
for(const [w,h] of [[31,17],[1000,1000],[3072,4080]]){
 const n=w*h,stride=Math.ceil(w/8),size=stride*h,input=new Uint8Array(n),output=new Uint8Array(size);let x=42;
 for(let i=0;i<n;i++){x=(Math.imul(x,1664525)+1013904223)>>>0;input[i]=x>>>31?255:0;}
 const js=()=>{for(let y=0;y<h;y++)packBinaryRow(input.subarray(y*w,(y+1)*w),output,y*stride);return output;};
 const ref=js().slice(),engines=[{name:'JS',fn:js,moduleBytes:0,linearBytes:0,startupMs:0}];
 for(const name of ['scalar','simd']){
  const bytes=readFileSync(`pack-${name}.wasm`),start=performance.now(),{instance}=await WebAssembly.instantiate(bytes),startupMs=performance.now()-start,{memory,pack_rows,__heap_base}=instance.exports;
  const src=Number(__heap_base.value),dst=src+n,need=dst+size;if(need>memory.buffer.byteLength)memory.grow(Math.ceil((need-memory.buffer.byteLength)/65536));
  const heap=new Uint8Array(memory.buffer),view=heap.subarray(dst,dst+size);heap.set(input,src);const kernel=()=>{pack_rows(src,dst,w,h);return view;};
  const copy=()=>{heap.set(input,src);pack_rows(src,dst,w,h);return view.slice();};
  engines.push({name:`WASM-${name}-resident`,fn:kernel,moduleBytes:bytes.length,linearBytes:memory.buffer.byteLength,startupMs},{name:`WASM-${name}-copy`,fn:copy,moduleBytes:bytes.length,linearBytes:memory.buffer.byteLength,startupMs});
 }
 for(const e of engines)for(let i=0;i<5;i++)assert.deepEqual(e.fn(),ref);
 const samples=Object.fromEntries(engines.map(e=>[e.name,[]]));for(let rep=0;rep<9;rep++)for(let j=0;j<engines.length;j++){const e=engines[(rep+j)%engines.length],start=performance.now(),out=e.fn();samples[e.name].push(performance.now()-start);assert.deepEqual(out,ref);}
 for(const {name,moduleBytes,linearBytes,startupMs} of engines){const times=samples[name];results.push({w,h,name,moduleBytes,linearBytes,startupMs,samplesMs:times,medianMs:[...times].sort((a,b)=>a-b)[4],bytes:size,parity:true});}
}
writeFileSync('wasm-results.json',JSON.stringify({node:process.version,results},null,2)+'\n');console.log(JSON.stringify(results.map(({samplesMs,...r})=>r),null,2));
