import test from "node:test";
import assert from "node:assert/strict";
import {sauvolaRolling,sauvolaReference} from "../../src/image/sauvola.js";
import {createRuntime} from "../../src/core/runtime.js";

const sizes=[1,2,7,31,33,200],radii=[0,1,15,40],ks=[0,.1,.2,.34,.5,1],Rs=[64,128];
const kinds=["flat","all-black","all-white","uniform-noise","binary-noise","document-like"];
function fixture(w,h,kind,seed){
 let state=seed>>>0;
 const rand=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return state>>>0;};
 const flat=rand()%256,p=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let v;
  switch(kind){
   case "flat":v=flat;break;
   case "all-black":v=0;break;
   case "all-white":v=255;break;
   case "uniform-noise":v=rand()%256;break;
   case "binary-noise":v=(rand()&1)*255;break;
   default:{
    const ink=(x%9<=4&&y%13>=2&&y%13<=8&&(x%9===0||y%13===2||y%13===8));
    v=Math.max(0,Math.min(255,(ink?35:240)-Math.floor(105*x/Math.max(1,w-1))-Math.floor(20*y/Math.max(1,h-1))+(rand()%17)-8));
   }
  }
  p[y*w+x]=v;
 }
 return p;
}
test("Build 2 squared threshold: zero mismatches with unchanged full-frame reference",async()=>{
 let cases=0,compared=0;
 for(const w of sizes)for(const h of sizes)for(const radius of radii)for(const k of ks)for(const R of Rs)for(const kind of kinds){
  const seed=(0x9e3779b9^Math.imul(++cases,0x85ebca6b))>>>0||1;
  const p=fixture(w,h,kind,seed),opts={radius,k,R,yieldRows:h};
  const a=(await createRuntime().run(ctx=>sauvolaRolling(p,w,h,ctx,opts))).output;
  const b=(await createRuntime().run(ctx=>sauvolaReference(p,w,h,ctx,opts))).output;
  let mismatches=0,first=-1;
  for(let i=0;i<p.length;i++)if(a[i]!==b[i]){mismatches++;if(first<0)first=i;}
  if(mismatches){
   const x=first%w,y=Math.floor(first/w),window=[];
   for(let yy=Math.max(0,y-radius);yy<Math.min(h,y+radius+1);yy++)for(let xx=Math.max(0,x-radius);xx<Math.min(w,x+radius+1);xx++)window.push(p[yy*w+xx]);
   const n=window.length,sum=window.reduce((s,v)=>s+v,0),square=window.reduce((s,v)=>s+v*v,0),mean=sum/n,variance=Math.max(0,square/n-mean*mean),A=p[first]-mean*(1-k),c=k*k/(R*R);
   assert.fail(JSON.stringify({case:cases,seed,w,h,radius,k,R,kind,mismatches,first:{index:first,x,y,p:p[first],rolling:a[first],reference:b[first],n,sum,square,mean,variance,A,lhs:A*A,rhs:c*mean*mean*variance,originalThreshold:mean*(1+k*(Math.sqrt(variance)/R-1)),window:window.length<=100?window:undefined}}));
  }
  compared+=p.length;
 }
 assert.equal(cases,10368);
 console.log(JSON.stringify({cases,compared,mismatches:0}));
});
