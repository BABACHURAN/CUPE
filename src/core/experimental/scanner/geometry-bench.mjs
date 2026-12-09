import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {detectDocument,planWarp,warpRows,homography} from './document-geometry.mjs';
const cases=[
 {name:'rectangle',q:[[80,65],[550,65],[550,430],[80,430]]},
 {name:'keystone',q:[[115,40],[570,115],[510,438],[60,398]]},
 {name:'rotated',q:[[200,35],[575,215],[450,450],[75,275]]},
 {name:'strong-keystone',q:[[170,45],[480,70],[590,435],[45,415]]},
 {name:'shadowed',q:[[105,55],[565,80],[520,430],[75,395]],shadow:true},
 {name:'noisy',q:[[90,60],[550,75],[565,410],[75,435]],noise:32},
 {name:'low-contrast',q:[[80,65],[550,65],[550,430],[80,430]],low:true,negative:true},
 {name:'clipped',q:[[0,60],[550,60],[550,440],[0,440]],negative:true},
 {name:'blank',q:null,negative:true},
 {name:'circle',circle:true,negative:true},
 {name:'two-pages',q:[[25,50],[300,50],[300,430],[25,430]],q2:[[340,50],[615,50],[615,430],[340,430]],negative:true},
 {name:'bright-background',q:[[80,65],[550,65],[550,430],[80,430]],invert:true,negative:true},
 {name:'holdout-tall',q:[[210,20],[460,60],[430,455],[140,420]],noise:20},
 {name:'holdout-skew',q:[[125,40],[590,140],[450,445],[50,355]],shadow:true,noise:18},
 {name:'holdout-small',q:[[270,180],[370,180],[370,300],[270,300]],negative:true},
 {name:'holdout-concave',q:[[100,65],[550,65],[550,435],[320,240],[100,435]],negative:true},
];
function inside(x,y,q){if(!q)return false;if(q.length===4)return q.every((a,i)=>{const b=q[(i+1)%4];return (b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0])>=0;});let odd=false;for(let i=0,j=q.length-1;i<q.length;j=i++){const a=q[i],b=q[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])odd=!odd;}return odd;}
function fixture(f,w,h){let seed=42;const data=new Uint8Array(w*h),q=f.q?.map(([x,y])=>[x*w/640,y*h/480]),q2=f.q2?.map(([x,y])=>[x*w/640,y*h/480]);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const px=x*640/w,py=y*480/h,ink=py%21<2&&px%45<30;const on=inside(x,y,q)||inside(x,y,q2)||(f.circle&&Math.hypot(px-320,py-240)<190);let v=on?(ink&&!f.low?65:235-(f.shadow?Math.round(70*x/w):0)):45;if(f.low)v=on?130:118;if(f.invert)v=on?55:220;if(!on&&!f.q&&!f.circle)v=100;data[y*w+x]=Math.max(0,Math.min(255,v+Math.floor((seed/2**32-.5)*(f.noise??8))));}return {data,q};}
function error(q,ref){return Math.max(...q.map((p,i)=>Math.hypot(p[0]-ref[i][0],p[1]-ref[i][1])));}
const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
const rows=[];
for(const [w,h] of [[640,480],[3072,2304]])for(const f of cases){const {data,q}=fixture(f,w,h);const times=[];let r;for(let repeat=0;repeat<3;repeat++){const start=performance.now();r=await detectDocument(data,w,h);times.push(performance.now()-start);}const err=r.corners&&q?error(r.corners,q):null;const pass=f.negative?r.status==='manual':r.status==='candidate'&&err<=.035*Math.hypot(w,h);rows.push({name:f.name,w,h,status:r.status,reason:r.reason??null,expected:f.negative?'manual':'candidate',maxCornerErrorPx:err,medianMs:median(times),trackedBytes:r.trackedBytes,pass});}
// Exact identity, bilinear interpolation on a linear plane, and independent corner mapping.
const w=256,h=192,input=Uint8Array.from({length:w*h},(_,i)=>(i*31)&255),q=[[0,0],[w-1,0],[w-1,h-1],[0,h-1]];
let chunks=[];for await(const r of warpRows(input,w,h,q,{width:w,height:h,maxChunkBytes:w*13}))chunks.push(r.data);assert.deepEqual(Buffer.concat(chunks.map(Buffer.from)),Buffer.from(input));
const linear=Uint8Array.from({length:128*128},(_,i)=>(i%128)+Math.floor(i/128));const skew=[[20,10],[100,15],[111,108],[8,100]],m=homography(skew);const points=[[0,0],[1,0],[1,1],[0,1]];for(let i=0;i<4;i++){const [u,v]=points[i],z=m[6]*u+m[7]*v+1;assert.ok(Math.abs((m[0]*u+m[1]*v+m[2])/z-skew[i][0])<1e-9);assert.ok(Math.abs((m[3]*u+m[4]*v+m[5])/z-skew[i][1])<1e-9);}
let maxErr=0;for await(const r of warpRows(linear,128,128,skew,{width:90,height:95,maxChunkBytes:900})){for(let y=0;y<r.rows;y++)for(let x=0;x<90;x++){const u=x/89,v=(y+r.y)/94,z=m[6]*u+m[7]*v+1,expected=Math.round(((m[0]+m[3])*u+(m[1]+m[4])*v+m[2]+m[5])/z);maxErr=Math.max(maxErr,Math.abs(r.data[y*90+x]-expected));}}assert.ok(maxErr<=1);
assert.throws(()=>planWarp(w,h,[q[0],q[2],q[1],q[3]]),RangeError);assert.throws(()=>planWarp(w,h,q,{width:50000,height:50000}),RangeError);assert.throws(()=>planWarp(w,h,q,{maxChunkBytes:1}),RangeError);
const rgb=Uint8Array.from({length:32*24*3},(_,i)=>i%251),rgbQ=[[0,0],[31,0],[31,23],[0,23]];const rgbChunks=[];for await(const b of warpRows(rgb,32,24,rgbQ,{channels:3,width:32,height:24,maxChunkBytes:288}))rgbChunks.push(Buffer.from(b.data));assert.deepEqual(Buffer.concat(rgbChunks),Buffer.from(rgb));
const da=new AbortController();const pending=detectDocument(fixture(cases[0],640,480).data,640,480,{signal:da.signal});setTimeout(()=>da.abort(),0);await assert.rejects(pending,{name:'AbortError'});
const abort=new AbortController();let bands=0;await assert.rejects(async()=>{for await(const b of warpRows(input,w,h,q,{signal:abort.signal,maxChunkBytes:1024})){bands++;abort.abort();}},{name:'AbortError'});assert.equal(bands,1);
const warps=[];for(const [W,H] of [[1000,1000],[3072,4080]]){const data=Uint8Array.from({length:W*H},(_,i)=>(i*31)&255),q=[[W*.1,H*.08],[W*.9,H*.1],[W*.94,H*.92],[W*.06,H*.9]],opts={width:W,height:H,maxChunkBytes:262144};let digest;const times=[];const p=planWarp(W,H,q,opts);for(let rep=0;rep<3;rep++){const hash=createHash('sha256'),start=performance.now();let bytes=0;for await(const b of warpRows(data,W,H,q,opts)){hash.update(b.data);bytes+=b.data.length;}times.push(performance.now()-start);assert.equal(bytes,p.outputBytes);const current=hash.digest('hex');if(digest)assert.equal(current,digest);digest=current;}warps.push({w:W,h:H,medianMs:median(times),blockBytes:p.maxBlockBytes,outputBytes:p.outputBytes,digest});}
const result={node:process.version,rows,warps,warpChecks:{identityPixels:w*h,rgbIdentityPixels:32*24,detectorCancel:true,linearMaxError:maxErr,invalidQuadsAndBudget:true,cancelAfterBand:true},passed:rows.filter(r=>r.pass).length,total:rows.length};writeFileSync('geometry-results.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
