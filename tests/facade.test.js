import test from 'node:test';import assert from 'node:assert/strict';
import {createCupe} from '../src/index.js';
const file={size:1000};
test('abort before start rejects, budget zero',async()=>{
 const cupe=createCupe({pdfBackend:async()=>({blob:{size:10},verified:true})});
 const c=new AbortController();c.abort();
 await assert.rejects(cupe.compress(file,{signal:c.signal}));
 assert.equal(cupe.budget.used,0);await cupe.close();
});
test('compress delegates to backend, leases released',async()=>{
 const cupe=createCupe({pdfBackend:async()=>({blob:{size:250},verified:true})});
 const out=await cupe.compress(file,{mode:'balanced'});
 assert.equal(out.report.outputBytes,250);assert.equal(out.report.verified,true);
 assert.equal(cupe.budget.used,0);await cupe.close();
});
test('no backend is an honest error',async()=>{
 const cupe=createCupe();
 await assert.rejects(cupe.compress(file),/no PDF backend/);
 assert.equal(cupe.budget.used,0);await cupe.close();
});
test('second job while active is rejected',async()=>{
 let release;const gate=new Promise(r=>release=r);
 const cupe=createCupe({pdfBackend:async()=>{await gate;return{blob:{size:1}}}});
 const first=cupe.compress(file);
 await assert.rejects(cupe.compress(file),/already active/);
 release();await first;await cupe.close();
});
test('close throws on leaked lease',async()=>{
 const cupe=createCupe();const lease=cupe.budget.reserve(10);
 await assert.rejects(cupe.close(),/leaked/);lease.release();await cupe.close();
});
