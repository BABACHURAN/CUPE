import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {encodeOptimizedPng,planPngExport} from '../competitive/build51-png.js';
import {writePackedPdf} from './writer.js';
async function fixture(w,h,depth=1){
 const plan=planPngExport(w,h,depth), rows=[];
 for(let y=0;y<h;y++){const row=new Uint8Array(plan.rowBytes);for(let x=0;x<w;x++)if((x+y)%3===0){if(depth===1)row[1+(x>>3)]|=128>>(x%8);else row[x+1]=255;}rows.push(row);}
 async function* blocks(){for(let y=0;y<h;y+=plan.rowsPerBlock){const n=Math.min(plan.rowsPerBlock,h-y),b=new Uint8Array(n*plan.rowBytes);for(let i=0;i<n;i++)b.set(rows[y+i],i*plan.rowBytes);yield b;}}
 const {blob}=await encodeOptimizedPng(blocks(),w,h,{bitDepth:depth});return {blob,raw:Buffer.concat(rows)};
}
test('multipage exact compressed image data, geometry and byte offsets',async()=>{
 const a=await fixture(13,7),b=await fixture(3072,4080);
 const pdf=await writePackedPdf([{png:a.blob,dpi:72},{png:b.blob,dpi:300}]);
 const bytes=Buffer.from(await pdf.arrayBuffer()),s=bytes.toString('latin1');
 assert.match(s,/\/Count 2/);assert.match(s,/\/MediaBox \[0 0 13.000000 7.000000\]/);assert.match(s,/\/MediaBox \[0 0 737.280000 979.200000\]/);
 const images=[...s.matchAll(/\/Subtype \/Image[^\n]*\/Length (\d+) >>\nstream\n/g)];assert.equal(images.length,2);
 for(const [i,m] of images.entries()){assert.match(m[0],/\/DeviceGray \/BitsPerComponent 1/);const start=m.index+m[0].length;assert.deepEqual(inflateSync(bytes.subarray(start,start+Number(m[1]))),[a.raw,b.raw][i]);}
 const xref=Number(/startxref\n(\d+)/.exec(s)[1]);assert.equal(s.slice(xref,xref+4),'xref');
 const lines=s.slice(xref).split('\n');assert.equal(lines[1],'0 9');for(let id=1;id<9;id++){const off=Number(lines[id+2].slice(0,10));assert.ok(s.slice(off).startsWith(id+' 0 obj\n'));}
});
test('reject unsupported input and cancellation',async()=>{
 const a=await fixture(9,3),b=await fixture(9,3,8);
 await assert.rejects(writePackedPdf([]));await assert.rejects(writePackedPdf([{png:b.blob,dpi:72}]));
 await assert.rejects(writePackedPdf([{png:a.blob,dpi:0}]));
 await assert.rejects(writePackedPdf([{png:a.blob.slice(0,-1),dpi:72}]));
 const c=new AbortController();c.abort();await assert.rejects(writePackedPdf([{png:a.blob,dpi:72}],{signal:c.signal}),{name:'AbortError'});
 const d=new AbortController();await assert.rejects(writePackedPdf([{png:a.blob,dpi:72}],{signal:d.signal,onProgress:()=>d.abort()}),{name:'AbortError'});
});
