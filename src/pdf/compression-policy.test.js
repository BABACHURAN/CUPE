import test from 'node:test';
import assert from 'node:assert/strict';
import {compressWithPolicy,planCompression} from './compression-policy.js';
const blob=n=>new Blob([new Uint8Array(n)],{type:'application/pdf'});
const supported={status:'supported',encrypted:false,signed:false,hasForms:false,hasAnnotations:false,hasOtherProtectedFeatures:false,pageCount:2};
const valid=async()=>({ok:true,pageCount:2});
const opts={inspection:supported,validateCandidate:valid};
test('exact Toolbox presets, bounded ladder and raster opt-in',()=>{
 assert.deepEqual(planCompression({mode:'balanced',sourceBytes:100,allowRasterization:true}),[{kind:'raster',dpi:150,quality:.75}]);
 assert.deepEqual(planCompression({mode:'small',sourceBytes:100,allowRasterization:true}),[{kind:'raster',dpi:110,quality:.60}]);
 assert.equal(planCompression({mode:'target',sourceBytes:100,targetBytes:10,allowRasterization:true}).length,9);
 assert.equal(planCompression({mode:'target',sourceBytes:100,targetBytes:10,allowRasterization:true,maxAttempts:2}).length,2);
 assert.deepEqual(planCompression({mode:'target',sourceBytes:100,targetBytes:10}),[]);
});
test('already under target: no parse, rewrite or adapter call',async()=>{
 const b=blob(100),r=await compressWithPolicy(b,{mode:'target',targetBytes:100,adapters:{tidy:()=>assert.fail()}});
 assert.equal(r.blob,b);assert.equal(r.targetMet,true);assert.equal(r.attempts.length,0);
});
test('light keeps original when output grows',async()=>{
 const b=blob(100),r=await compressWithPolicy(b,{...opts,adapters:{tidy:async()=>blob(101)}});
 assert.equal(r.blob,b);assert.equal(r.selected,'original');
});
test('validated smaller candidate selected',async()=>{
 const r=await compressWithPolicy(blob(100),{...opts,adapters:{tidy:async()=>blob(60)}});assert.equal(r.outputBytes,60);
});
test('unknown, encrypted, signed, forms, annotations and other protected features fail closed',async()=>{
 for(const inspection of [undefined,{status:'unknown'}, {...supported,encrypted:true},{...supported,signed:true},{...supported,hasForms:true},{...supported,hasAnnotations:true},{...supported,hasOtherProtectedFeatures:true},{...supported,hasOtherProtectedFeatures:undefined}]){
  const b=blob(100),r=await compressWithPolicy(b,{...opts,inspection,adapters:{tidy:()=>assert.fail()}});
  assert.equal(r.blob,b);
 }
});
test('validator required and page count mismatch rejected',async()=>{
 const b=blob(100);
 assert.equal((await compressWithPolicy(b,{inspection:supported,adapters:{tidy:()=>assert.fail()}})).blob,b);
 assert.equal((await compressWithPolicy(b,{...opts,validateCandidate:async()=>({ok:true,pageCount:1}),adapters:{tidy:async()=>blob(10)}})).blob,b);
});
test('retain smallest validated result even if later attempts grow or fail',async()=>{
 let i=0;const sizes=[80,50,70,40];const r=await compressWithPolicy(blob(100),{...opts,mode:'target',targetBytes:20,allowRasterization:true,maxAttempts:4,adapters:{raster:async()=>blob(sizes[i++])},validateCandidate:async b=>({ok:b.size!==40,pageCount:2})});
 assert.equal(r.outputBytes,50);assert.equal(r.targetMet,false);assert.equal(r.reason,'target-not-met');
});
test('target achieved stops before additional attempts',async()=>{
 let i=0;const r=await compressWithPolicy(blob(100),{...opts,mode:'target',targetBytes:60,allowRasterization:true,adapters:{raster:async()=>blob(++i===1?80:55)}});
 assert.equal(i,2);assert.equal(r.targetMet,true);
});
test('source, candidate and page budgets are enforced',async()=>{
 const b=blob(100);
 for(const limits of [{maxSourceBytes:99},{maxPages:1}])assert.equal((await compressWithPolicy(b,{...opts,...limits,adapters:{tidy:()=>assert.fail()}})).blob,b);
 assert.equal((await compressWithPolicy(b,{...opts,maxCandidateBytes:20,adapters:{tidy:async()=>blob(30)}})).blob,b);
});
test('cancellation does not select original or start fallback',async()=>{
 const c=new AbortController();let calls=0;
 await assert.rejects(compressWithPolicy(blob(100),{...opts,signal:c.signal,mode:'target',targetBytes:10,allowRasterization:true,adapters:{raster:async()=>{calls++;c.abort();return blob(30);}}}),{name:'AbortError'});assert.equal(calls,1);
});
test('adapter error falls through without losing original',async()=>{
 const b=blob(100),r=await compressWithPolicy(b,{...opts,adapters:{tidy:async()=>{throw Error('failure');}}});assert.equal(r.blob,b);assert.equal(r.attempts[0].status,'failed');
});
test('invalid mode, target and attempt bounds reject',async()=>{
 for(const extra of [{mode:'bad'},{mode:'target',targetBytes:0},{maxAttempts:10}])await assert.rejects(compressWithPolicy(blob(100),extra),RangeError);
});
