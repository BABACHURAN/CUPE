import test from "node:test";
import assert from "node:assert/strict";
import {guardedSquaredPixel,sauvolaRolling,sauvolaReference} from "../../src/image/sauvola.js";
import {createRuntime} from "../../src/core/runtime.js";
function original(p,m,v,k,R){return p>m*(1+k*(Math.sqrt(v)/R-1))?255:0;}
function check(p,m,v,k,R){
 const fast=R>=64&&R<=256,c=fast?k*k/(R*R):0;
 assert.equal(guardedSquaredPixel(p,m,v,k,R,1-k,c,fast),original(p,m,v,k,R),JSON.stringify({p,m,v,k,R}));
}
test("Build 2.1: original underflow counterexample and extreme accepted parameters",async()=>{
 for(const pixels of [[128],[0],[255],[0,255,128,127],[255,255,255,255]]){
  const w=pixels.length,h=1,p=Uint8Array.from(pixels);
  for(const radius of [0,1,15,65535])for(const k of [0,Number.MIN_VALUE,1e-200,.1,.2,.34,.5,1])for(const R of [Number.MIN_VALUE,1e-200,1e-160,1,63.99999999999999,64,128,256,256.00000000000006,1e160,Number.MAX_VALUE]){
   const opts={radius,k,R,yieldRows:h};
   const a=(await createRuntime().run(ctx=>sauvolaRolling(p,w,h,ctx,opts))).output;
   const b=(await createRuntime().run(ctx=>sauvolaReference(p,w,h,ctx,opts))).output;
   assert.deepEqual(a,b,JSON.stringify({pixels,radius,k,R}));
  }
 }
});
test("Build 2.1: exact near-boundary decisions across two-point moment populations",()=>{
 let cases=0;
 for(let a=0;a<256;a+=3)for(let b=0;b<256;b+=5)for(const [na,nb] of [[1,1],[1,30],[30,1],[480,481]]){
  const n=na+nb,m=(na*a+nb*b)/n,v=Math.max(0,(na*a*a+nb*b*b)/n-m*m);
  for(const k of [0,Number.MIN_VALUE,1e-200,.1,.2,.34,.5,1])for(const R of [64,128,256]){
   const t=m*(1+k*(Math.sqrt(v)/R-1));
   for(const p of new Set([0,255,a,b,Math.floor(t),Math.ceil(t),Math.floor(m*(1-k)),Math.ceil(m*(1-k))])){
    if(Number.isInteger(p)&&p>=0&&p<=255){check(p,m,v,k,R);cases++;}
   }
  }
 }
 console.log(JSON.stringify({boundaryChecks:cases,mismatches:0}));
});
test("Build 2.1: deterministic moments at engineered threshold equality and adjacent k",()=>{
 let state=0x721bcc3d,cases=0;
 const rng=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0;};
 for(let i=0;i<30000;i++){
  const a=rng()%256,b=rng()%256,na=1+rng()%100000,nb=1+rng()%100000,n=na+nb;
  const m=(a*na+b*nb)/n,v=Math.max(0,(a*a*na+b*b*nb)/n-m*m);
  const R=64+(rng()%193),p=rng()%256,den=m*(Math.sqrt(v)/R-1);
  if(den===0)continue;
  const k=(p-m)/den;
  for(const delta of [0,-Number.EPSILON,Number.EPSILON,-1e-12,1e-12]){
   const t=k+delta;if(t>=0&&t<=1){check(p,m,v,t,R);cases++;}
  }
 }
 console.log(JSON.stringify({engineeredBoundaryChecks:cases,mismatches:0}));
});
