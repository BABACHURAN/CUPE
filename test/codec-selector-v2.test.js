import test from 'node:test';
import assert from 'node:assert/strict';
import {selectImageCodec,jpegFrame,jpegSizeWorthTesting} from '../src/pdf/v2/codec-selector.js';
test('lossless selection packs exact binary including odd row widths',async()=>{
 const width=133,height=513,a=new Uint8Array(width*height);
 let x=9;for(let i=0;i<a.length;i++){x^=x<<13;x^=x>>>17;x^=x<<5;a[i]=x&1?255:0;}
 const r=await selectImageCodec(new Blob([a]),{width,height});
 assert.equal(r.candidate.codec,'packed-exact');assert.equal(r.candidate.bits,1);assert.equal(r.candidate.exact,true);
 const v=new Uint8Array(await new Response(r.candidate.blob.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)assert.equal(a[y*width+x],v[y*Math.ceil(width/8)+(x>>3)]&(128>>(x&7))?255:0);
});
test('nonbinary grayscale never silently quantized',async()=>{
 const width=100,height=100,a=new Uint8Array(width*height).fill(244);a[120]=200;
 const r=await selectImageCodec(new Blob([a]),{width,height});
 assert.ok(r.candidate?.exact);assert.notEqual(r.candidate.codec,'packed-exact');assert.equal(r.candidate.bits,8);
});
test('raw length budget and abort',async()=>{
 await assert.rejects(selectImageCodec(new Blob(['x']),{width:5,height:5}),/raw-layout-budget/);
 const c=new AbortController();c.abort();
 await assert.rejects(selectImageCodec(new Blob([new Uint8Array(100)]),{width:10,height:10,signal:c.signal}),{name:'AbortError'});
});
test('JPEG frame metadata distinguishes RGB and grayscale; rejects malformed input',()=>{
 function frame(c){return Uint8Array.of(255,216,255,192,0,8+3*c,8,0,10,0,20,c,...Array.from({length:c},(_,i)=>[i+1,17,0]).flat(),255,218);}
 assert.deepEqual(jpegFrame(frame(3)),{width:20,height:10,colors:3});assert.deepEqual(jpegFrame(frame(1)),{width:20,height:10,colors:1});
 assert.throws(()=>jpegFrame(frame(4)),/jpeg-components/);assert.throws(()=>jpegFrame(Uint8Array.of(0)),/jpeg-soi/);
});

test('strict size-first comparison rejects equal or larger JPEG before decoding',()=>{assert.equal(jpegSizeWorthTesting(100,164),false);assert.equal(jpegSizeWorthTesting(99,164),true);assert.equal(jpegSizeWorthTesting(NaN,164),false);});
test('binary route skips predictors and JPEG while preserving exactness',async()=>{const a=new Uint8Array(129*101);for(let i=0;i<a.length;i++)a[i]=i%7===0?0:255;const r=await selectImageCodec(new Blob([a]),{width:129,height:101,mode:'maximum'});assert.ok(r.candidate.exact);assert.deepEqual(r.attempts.map(x=>x.codec),['packed-exact','plain']);});
