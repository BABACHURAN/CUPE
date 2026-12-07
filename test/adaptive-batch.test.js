import test from 'node:test';
import assert from 'node:assert/strict';
import {writeCanonicalBatch} from '../src/pdf/canonical-batch-core.js';
import {compressAdaptiveBatches,abpLimits} from '../src/pdf/adaptive-batch.js';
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

class Sink{
 constructor(){this.size=0;this.flushed=false;}
 getSize(){return this.size;}
 write(data,{at}){assert.equal(at,this.size);const n=Math.min(data.length,113);this.size+=n;return n;}
 flush(){this.flushed=true;}
}
test('batch core verifies raw image and handles short writes, returns continuous offsets',async()=>{
 const b=fixture(),handle=new Sink();
 const r=await writeCanonicalBatch(b,{handle});
 assert.equal(r.count,1);assert.equal(r.startPage,0);assert.equal(r.endPage,1);assert.equal(r.changedImages,1);
 assert.equal(r.position,handle.size);assert.equal(handle.flushed,true);assert.deepEqual(r.offsets.map(x=>x[0]),[1,2,3,4,5]);
 assert.ok(r.position<b.size);
});
test('oversized single image rejects instead of forcing a larger batch',async()=>{
 await assert.rejects(writeCanonicalBatch(fixture(),{handle:new Sink(),maxBatchBytes:100}),/single-page-batch-budget/);
});
test('invalid checkpoint position and malformed source rejected',async()=>{
 await assert.rejects(writeCanonicalBatch(fixture(),{handle:new Sink(),position:1}));
 await assert.rejects(writeCanonicalBatch(fixture({invalid:true}),{handle:new Sink()}));
});
test('ABP rejects oversized input without touching bytes; abort propagates',async()=>{
 class Trap extends Blob{get size(){return abpLimits.sourceBytes+1;}slice(){throw Error('unexpected read');}arrayBuffer(){throw Error('unexpected read');}}
 const b=new Trap(['x']);const r=await compressAdaptiveBatches(b);assert.equal(r.blob,b);assert.equal(r.reason,'source-budget');
 const c=new AbortController();c.abort();await assert.rejects(compressAdaptiveBatches(fixture(),{signal:c.signal}),{name:'AbortError'});
});
