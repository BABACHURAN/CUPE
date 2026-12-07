import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {encodePredictor,verifyPredictor} from '../src/pdf/png-predictor.js';
test('known RGB Sub residuals match independent zlib decoding',async()=>{
 const raw=new Blob([Uint8Array.of(10,20,30,15,18,40)]);
 const opts={width:2,height:1,colors:3,mode:'sub'};
 const r=await encodePredictor(raw,opts);
 assert.deepEqual([...inflateSync(Buffer.from(await r.blob.arrayBuffer()))],[1,10,20,30,5,254,10]);
 assert.deepEqual(r.decodeParms,{Predictor:15,Colors:3,BitsPerComponent:8,Columns:2});
 assert.equal(await verifyPredictor(raw,r,opts),true);
});
test('Up predictor resets first row only; preserves across 256 KiB blocks',async()=>{
 const width=1024,height=520,raw=new Uint8Array(width*height);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)raw[y*width+x]=(x+y)&255;
 const b=new Blob([raw]),opts={width,height,mode:'up'};
 const r=await encodePredictor(b,opts),z=inflateSync(Buffer.from(await r.blob.arrayBuffer()));
 assert.equal(z.length,(width+1)*height);
 for(let y=1;y<height;y++){assert.equal(z[y*(width+1)],2);assert.equal(z[y*(width+1)+1],1);}
 assert.equal(await verifyPredictor(b,r,opts),true);
});
test('all four modes round-trip deterministic grayscale and RGB; corrupted source rejected',async()=>{
 for(const colors of [1,3]){
  const width=71,height=59,a=new Uint8Array(width*height*colors);
  for(let i=0;i<a.length;i++)a[i]=(i*31+(i>>4)*13)&255;
  const b=new Blob([a]),opts={width,height,colors};
  for(const mode of ['plain','sub','up','adaptive']){
   const r=await encodePredictor(b,{...opts,mode});
   assert.equal(await verifyPredictor(b,r,opts),true);
   if(mode!=='plain')assert.equal(r.filters.reduce((a,b)=>a+b,0),height);
   const wrong=a.slice();wrong[123]^=1;assert.equal(await verifyPredictor(new Blob([wrong]),r,opts),false);
  }
 }
});
test('output cap, malformed dimensions, invalid filter and cancellation',async()=>{
 const b=new Blob([new Uint8Array(64)]),opts={width:8,height:8};
 assert.equal(await encodePredictor(b,{...opts,maxOutputBytes:1}),null);
 await assert.rejects(encodePredictor(b,{width:9,height:8}),/image-budget-or-length/);
 await assert.rejects(encodePredictor(b,{...opts,colors:4}),/unsupported/);
 const invalid=new Uint8Array(72);invalid[0]=5;
 const z=await new Response(new Blob([invalid]).stream().pipeThrough(new CompressionStream('deflate'))).blob();
 assert.equal(await verifyPredictor(b,{blob:z,predictor:15},opts),false);
 const c=new AbortController();c.abort();await assert.rejects(encodePredictor(b,{...opts,signal:c.signal}),{name:'AbortError'});
});
