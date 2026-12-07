import test from "node:test";
import assert from "node:assert/strict";
import {reciprocalInteriorPixel,sauvolaRolling} from "../../src/image/sauvola.js";
import {sauvolaRolling as frozen,guardedSquaredPixel} from "./build21-frozen-sauvola.js";
import {createRuntime} from "../../src/core/runtime.js";
function check(p,s,q,n,k,R){
 const fast=R>=64&&R<=256,c=fast?k*k/(R*R):0,m=s/n,v=Math.max(0,q/n-m*m);
 const expected=guardedSquaredPixel(p,m,v,k,R,1-k,c,fast);
 const actual=reciprocalInteriorPixel(p,s,q,n,fast?1/n:0,k,R,1-k,c,fast);
 assert.equal(actual,expected,JSON.stringify({p,s,q,n,k,R}));
 assert.equal(actual,p>m*(1+k*(Math.sqrt(v)/R-1))?255:0);
}
test("Build 3 reciprocal: exact two-point moments and engineered boundaries",()=>{
 let state=0x721bcc3d,checks=0;
 const rng=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0;};
 for(let i=0;i<40000;i++){
  const a=rng()%256,b=rng()%256;
  const scale=i%4===0?16:1,na=1+(rng()%4294967295)*scale,nb=1+(rng()%4294967295)*scale,n=na+nb;
  const s=na*a+nb*b,q=na*a*a+nb*b*b;
  assert(Number.isSafeInteger(q)&&n<=Number.MAX_SAFE_INTEGER/65025);
  const m=s/n,v=Math.max(0,q/n-m*m),R=[64,128,256,1,Number.MIN_VALUE,Number.MAX_VALUE][i%6];
  const p=rng()%256,den=m*(Math.sqrt(v)/R-1),eq=(p-m)/den;
  for(const k of [0,Number.MIN_VALUE,.1,.2,.34,.5,1,eq,eq-Number.EPSILON,eq+Number.EPSILON]){
   if(!Number.isFinite(k)||k<0||k>1)continue;
   const threshold=m*(1+k*(Math.sqrt(v)/R-1));
   for(const pixel of new Set([0,255,a,b,p,Math.floor(threshold),Math.ceil(threshold)])){
    if(!Number.isInteger(pixel)||pixel<0||pixel>255)continue;
    check(pixel,s,q,n,k,R);checks++;
   }
  }
 }
 console.log("BUILD3_MOMENTS "+JSON.stringify({checks,mismatches:0}));
});
test("Build 3 reciprocal: frozen Build 2.1 image parity and identical tracked bytes",async()=>{
 let cases=0,pixels=0,state=0x1234abcd;
 const rng=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0;};
 for(const w of [1,2,7,31,33,200])for(const h of [1,7,33,67])for(const radius of [0,1,15,40,65535])for(const k of [0,.2,.34,1])for(const R of [64,128,256,Number.MIN_VALUE,Number.MAX_VALUE])for(const kind of [0,1,2]){
  const input=Uint8Array.from({length:w*h},(_,i)=>kind===0?rng()%256:kind===1?128:(i%7===0?0:255));
  const options={radius,k,R,yieldRows:h},budgetBytes=w*h+16*w;
  const a=await createRuntime({budgetBytes}).run(ctx=>sauvolaRolling(input,w,h,ctx,{...options,budgetBytes}));
  const b=await createRuntime({budgetBytes}).run(ctx=>frozen(input,w,h,ctx,{...options,budgetBytes}));
  assert.deepEqual(a.output,b.output,JSON.stringify({w,h,radius,k,R,kind}));
  assert.equal(a.peakTrackedBytes,budgetBytes);assert.equal(b.peakTrackedBytes,budgetBytes);
  cases++;pixels+=input.length;
 }
 console.log("BUILD3_IMAGES "+JSON.stringify({cases,pixels,mismatches:0}));
});
