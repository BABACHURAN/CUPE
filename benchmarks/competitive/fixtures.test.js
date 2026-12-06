import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {makeFixture,FIXTURE_KINDS,FIXTURE_SIZES,FIXTURE_MAX_PIXELS} from "./fixtures.js";
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");

test("small fixture geometry and exact intensity patterns",()=>{
  assert.deepEqual([...makeFixture({kind:"uniform",width:1,height:1}).pixels],[128]);
  assert.deepEqual([...makeFixture({kind:"gradient",width:3,height:2}).pixels],[0,85,170,85,170,255]);
  assert.deepEqual([...makeFixture({kind:"edge",width:5,height:2}).pixels],[32,32,32,224,224,32,32,32,224,224]);
  assert.deepEqual([...makeFixture({kind:"noise",width:4,height:1,seed:1}).pixels],[33,1,197,79]);
});
test("all fixture kinds reproducible across independent allocations",()=>{
  for(const kind of FIXTURE_KINDS){
    const opts={kind,width:127,height:91,seed:42};
    const a=makeFixture(opts),b=makeFixture(opts);
    assert.equal(a.pixels.length,127*91);
    assert.notEqual(a.pixels,b.pixels);
    assert.equal(hash(a.pixels),hash(b.pixels));
    assert.equal(a.mask,null);
  }
  assert.notEqual(hash(makeFixture({kind:"noise",width:127,height:91,seed:42}).pixels),hash(makeFixture({kind:"noise",width:127,height:91,seed:43}).pixels));
});
test("document masks distinguish ink and background and survive shadowing",()=>{
  const opts={width:127,height:91,seed:42,withMask:true};
  const a=makeFixture({...opts,kind:"document"}),b=makeFixture({...opts,kind:"shadowed"});
  assert.deepEqual(a.mask,b.mask);
  assert.notEqual(hash(a.pixels),hash(b.pixels));
  assert.ok(a.mask.includes(0)&&a.mask.includes(1));
  for(let i=0;i<a.mask.length;i++){
    assert.ok(a.mask[i]===0||a.mask[i]===1);
    assert.ok(a.mask[i]?a.pixels[i]<64:a.pixels[i]>200);
    assert.ok(b.pixels[i]<=a.pixels[i]);
  }
});
test("representative dimensions include 12.53 MP without an unnecessary mask",()=>{
  const {width,height}=FIXTURE_SIZES.at(-1);
  const f=makeFixture({kind:"gradient",width,height});
  assert.equal(f.pixels.byteLength,12_533_760);
  assert.equal(f.mask,null);
  assert.equal(f.pixels[0],0);
  assert.equal(f.pixels.at(-1),255);
});
test("rejects invalid options before allocation",()=>{
  for(const opts of [{width:0,height:1},{width:1.5,height:1},{width:FIXTURE_MAX_PIXELS,height:2},{width:2,height:2,seed:0},{width:2,height:2,seed:2**32},{width:2,height:2,kind:"other"},{width:2,height:2,kind:"noise",withMask:true}]){
    assert.throws(()=>makeFixture(opts),RangeError);
  }
  assert.throws(()=>makeFixture({width:2,height:2,withMask:"true"}),TypeError);
});
