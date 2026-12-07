import test from 'node:test';
import assert from 'node:assert/strict';
import {optimizeCanonicalScan} from '../src/pdf/canonical-scan-lossless.js';
const enc=new TextEncoder();
function fixture({width=64,height=64,mode='raw',invalid=false}={}){
 const parts=[],offsets=[0];let pos=0;
 const push=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);pos+=b.length;};
 const obj=(id,s)=>{offsets[id]=pos;push(id+' 0 obj\n'+s+'\nendobj\n');};
 push(new Uint8Array([37,80,68,70,45,49,46,52,10,37,226,227,207,211,10]));
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 64 64] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>');
 const c='q 64 0 0 64 0 0 cm /Im0 Do Q\n';
 obj(4,'<< /Length '+c.length+'  >>\nstream\n'+c+'\nendstream');
 const raw=new Uint8Array(width*height).fill(220);
 if(mode==='noise')for(let i=0;i<raw.length;i++)raw[i]=(i*31+(i>>8)*17)%256;
 offsets[5]=pos;
 push('5 0 obj\n<< /Length '+raw.length+' /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceGray /BitsPerComponent 8 '+(invalid?'/SMask 6 0 R ':'')+' >>\nstream\n');
 push(raw);push('\nendstream\nendobj\n');
 const x=pos;push('xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
test('canonical raw image stream becomes smaller and verified; second run unchanged',async()=>{
 const original=fixture();const r=await optimizeCanonicalScan(original);
 assert.equal(r.selected,'lossless-scan',JSON.stringify(r));
 assert.equal(r.changedImages,1);assert.ok(r.outputBytes<original.size);
 const b=await optimizeCanonicalScan(r.blob);assert.equal(b.blob,r.blob);assert.equal(b.reason,'no-smaller-lossless-candidate');
});
test('unsupported extra image dictionary key returns same original',async()=>{
 const b=fixture({invalid:true});assert.equal((await optimizeCanonicalScan(b)).blob,b);
});
test('source and retained budgets safe fallback',async()=>{
 const b=fixture();assert.equal((await optimizeCanonicalScan(b,{budget:{sourceBytes:100}})).blob,b);
 assert.equal((await optimizeCanonicalScan(b,{budget:{retainedBytes:1}})).blob,b);
});
test('image budget and malformed length safe fallback',async()=>{
 const b=fixture();assert.equal((await optimizeCanonicalScan(b,{budget:{imageBytes:128}})).blob,b);
 const bad=new Blob([b.slice(0,b.size-15)]);assert.equal((await optimizeCanonicalScan(bad)).blob,bad);
});
test('cancellation before and during work propagates',async()=>{
 const b=fixture();const c=new AbortController();c.abort();
 await assert.rejects(optimizeCanonicalScan(b,{signal:c.signal}),{name:'AbortError'});
 const d=new AbortController();await assert.rejects(optimizeCanonicalScan(b,{signal:d.signal,onProgress:()=>d.abort()}),{name:'AbortError'});
});
