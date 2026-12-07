import test from 'node:test';
import assert from 'node:assert/strict';
import {admitPdf,selectMemoryProfile} from '../src/pdf/memory-admission.js';
import {compressLowMemoryScan} from '../src/pdf/low-memory-scan.js';
const MiB=1048576;
// Fake a large immutable Blob's metadata without allocating large test files.
// No reads or slices must occur when rejected before processing.
class ReadTrap extends Blob{
 constructor(size){super(['x']);this.fakeSize=size;this.reads=0;}
 get size(){return this.fakeSize;}
 slice(){this.reads++;throw Error('must not read');}
 arrayBuffer(){this.reads++;throw Error('must not read');}
 stream(){this.reads++;throw Error('must not read');}
}
test('unknown memory and 2 GiB choose conservative limits; 4 GiB defaults low',()=>{
 for(const deviceMemoryGiB of [undefined,null,NaN,0,2]){
  assert.equal(selectMemoryProfile({deviceMemoryGiB}).tier,'constrained');
  assert.equal(selectMemoryProfile({deviceMemoryGiB,mode:'standard'}).tier,'constrained');
 }
 assert.equal(selectMemoryProfile({deviceMemoryGiB:4}).tier,'low');
 assert.equal(selectMemoryProfile({deviceMemoryGiB:4,mode:'standard'}).tier,'low');
 assert.equal(selectMemoryProfile({deviceMemoryGiB:8,mode:'low'}).tier,'low');
 assert.equal(selectMemoryProfile({deviceMemoryGiB:8}).tier,'standard');
});
test('hard source limit exactly at boundary; one byte above rejected without read',async()=>{
 for(const [deviceMemoryGiB,limit] of [[undefined,32],[2,32],[4,64],[8,128]]){
  const exact=new ReadTrap(limit*MiB);assert.equal(admitPdf(exact,{deviceMemoryGiB}).accepted,true);
  const large=new ReadTrap(limit*MiB+1);
  const r=await compressLowMemoryScan(large,{deviceMemoryGiB:deviceMemoryGiB??null});
  assert.equal(r.blob,large);assert.equal(r.reason,'source-budget');assert.equal(large.reads,0);
 }
});
test('bounded inspection must reject unknown, protected, excessive pages and decoded pixels',()=>{
 const b=new Blob(['pdf']),inspection={status:'supported',encrypted:false,signed:false,hasProtectedFeatures:false,pages:100,maxDecodedImageBytes:16*MiB};
 const a=i=>admitPdf(b,{deviceMemoryGiB:4,inspection:i});
 assert.equal(a(inspection).accepted,true);
 assert.equal(a({...inspection,pages:101}).reason,'page-budget');
 assert.equal(a({...inspection,maxDecodedImageBytes:16*MiB+1}).reason,'decoded-image-budget');
 for(const i of [null,{}, {...inspection,encrypted:true},{...inspection,signed:true},{...inspection,hasProtectedFeatures:true},{...inspection,maxDecodedImageBytes:NaN}])assert.equal(a(i).accepted,false);
});
test('unsupported source remains original and cancellation propagates',async()=>{
 const b=new Blob(['not a PDF']);
 assert.equal((await compressLowMemoryScan(b,{deviceMemoryGiB:4})).blob,b);
 const c=new AbortController();c.abort();
 await assert.rejects(compressLowMemoryScan(b,{signal:c.signal}),{name:'AbortError'});
});
