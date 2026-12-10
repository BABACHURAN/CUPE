import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createWorkerPool} from './worker-pool.mjs';
class Fake extends EventEmitter {
 constructor({post,terminate}={}){super();this.send=post;this.stop=terminate;this.terminations=0;}
 postMessage(msg){this.send?.call(this,msg);}
 terminate(){this.terminations++;return this.stop?.call(this);}
}
const reply=function({id,payload}){this.emit('message',{id,ok:true,value:payload});};
test('reply followed by synchronous error retires invalidated worker',async()=>{
 let calls=0,first;const p=createWorkerPool({factory:()=>{const w=new Fake({post:++calls===1?function(m){reply.call(this,m);this.emit('error',Error('late fault'));}:reply});first??=w;return w;}});
 assert.equal(await p.run(7),7);assert.equal(first.terminations,1);assert.equal(p.stats().live,0);assert.equal(await p.run(8),8);assert.equal(calls,2);await p.close();
});
test('reply then exit invalidates worker before slot reuse',async()=>{let n=0;const p=createWorkerPool({factory:()=>new Fake({post:++n===1?function(m){reply.call(this,m);this.emit('exit',1);}:reply})});assert.equal(await p.run(1),1);assert.equal(p.stats().live,0);assert.equal(await p.run(2),2);assert.equal(n,2);await p.close();});
test('primary failure survives termination failure; retry close releases worker',async()=>{const w=new Fake({post(){throw Error('primary-post');},terminate(){if(this.terminations===1)throw Error('terminate-fault');}}),p=createWorkerPool({factory:()=>w});await assert.rejects(p.run(0),e=>e instanceof AggregateError&&e.errors.map(x=>x.message).join(',')==='primary-post,terminate-fault');assert.equal(p.stats().closed,true);assert.equal(p.stats().live,1);await p.close();assert.equal(p.stats().live,0);});
test('close waits for all slots despite one persistent termination failure',async()=>{let release;const gate=new Promise(r=>release=r);const a=new Fake({post:reply,terminate(){throw Error('termination fault');}}),b=new Fake({post:reply,terminate:()=>gate});let n=0;const p=createWorkerPool({size:2,factory:()=>[a,b][n++]});await Promise.all([p.run(1),p.run(2)]);let settled=false;const c=p.close();const observed=assert.rejects(c,AggregateError).finally(()=>settled=true);await new Promise(r=>setImmediate(r));assert.equal(settled,false);release();await observed;assert.equal(p.stats().live,1);a.stop=()=>{};await p.close();assert.equal(p.stats().live,0);});
test('concurrent close shares cleanup and does not terminate twice',async()=>{let release;const gate=new Promise(r=>release=r);const w=new Fake({post:reply,terminate:()=>gate});const p=createWorkerPool({factory:()=>w});await p.run(1);const a=p.close(),b=p.close();assert.equal(a,b);release();await Promise.all([a,b]);assert.equal(w.terminations,1);assert.equal(p.stats().live,0);});
test('reject timeout values that Node would clamp to 1ms',async()=>{const p=createWorkerPool({factory:()=>assert.fail('should not spawn')});for(const timeoutMs of [2147483648,Infinity,-1,NaN])await assert.rejects(p.run(0,{timeoutMs}),RangeError);await p.close();});
test('idle fault invalidates pool slot and recovery creates new worker',async()=>{let n=0,w;const p=createWorkerPool({factory:()=>{n++;return w=new Fake({post:reply});}});await p.run(1);w.emit('error',Error('idle fault'));await new Promise(r=>setImmediate(r));assert.equal(p.stats().live,0);assert.equal(await p.run(2),2);assert.equal(n,2);await p.close();});
