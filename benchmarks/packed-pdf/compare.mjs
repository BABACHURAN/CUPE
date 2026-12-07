import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import {createRuntime} from '../../src/core/runtime.js';
import {makeFixture} from '../competitive/fixtures.js';
import {optimizedPipeline,configs} from '../competitive/build51-runner.js';
import {writePackedPdf} from './writer.js';
const {PDFDocument,PDFName,PDFDict,PDFRawStream,PDFNumber}=createRequire(import.meta.url)(resolve(process.argv[2]));
const budgetBytes=67108864,params={radius:15,k:.2,R:128,budgetBytes};
const quantile=(a,q)=>{const s=[...a].sort((x,y)=>x-y),i=(s.length-1)*q,j=Math.floor(i);return s[j]+(s[Math.ceil(i)]-s[j])*(i-j);};
async function baseline(pages){
 const doc=await PDFDocument.create();
 for(const {png,dpi,w,h} of pages){const image=await doc.embedPng(await png.arrayBuffer());const pw=w*72/dpi,ph=h*72/dpi;doc.addPage([pw,ph]).drawImage(image,{x:0,y:0,width:pw,height:ph});}
 return new Blob([await doc.save()],{type:'application/pdf'});
}
async function verify(a,b,pages){
 const get=async blob=>PDFDocument.load(await blob.arrayBuffer());
 const docs=[await get(a),await get(b)];let pixels=0,decoded=[0,0];
 for(const d of docs)assert.equal(d.getPageCount(),pages.length);
 for(const [i,{w,h,dpi}] of pages.entries()){
  const raws=docs.map((d,j)=>{
   const page=d.getPage(i);assert.ok(Math.abs(page.getWidth()-w*72/dpi)<1e-5);assert.ok(Math.abs(page.getHeight()-h*72/dpi)<1e-5);
   const entries=page.node.Resources().lookup(PDFName.of('XObject'),PDFDict).entries();assert.equal(entries.length,1);
   const stream=d.context.lookup(entries[0][1],PDFRawStream),dict=stream.dict;
   const num=k=>dict.lookup(PDFName.of(k),PDFNumber).asNumber();
   const name=k=>dict.lookup(PDFName.of(k),PDFName).toString();
   assert.equal(num('Width'),w);assert.equal(num('Height'),h);assert.equal(name('Filter'),'/FlateDecode');
   assert.equal(num('BitsPerComponent'),j?1:8);assert.equal(name('ColorSpace'),j?'/DeviceGray':'/DeviceRGB');
   const raw=inflateSync(stream.getContents());assert.equal(raw.length,j?(Math.ceil(w/8)+1)*h:3*w*h);decoded[j]+=raw.length;return raw;
  });
  const [rgb,packed]=raws,stride=Math.ceil(w/8)+1;let mismatches=0;
  for(let y=0;y<h;y++){assert.equal(packed[y*stride],0);for(let x=0;x<w;x++){const v=255*((packed[y*stride+1+(x>>3)]>>(7-x%8))&1),p=3*(y*w+x);if(rgb[p]!==v||rgb[p+1]!==v||rgb[p+2]!==v)mismatches++;}}
  assert.equal(mismatches,0);pixels+=w*h;
 }
 return {pixels,mismatches:0,baselineInflatedBytes:decoded[0],packedInflatedBytesIncludingFilters:decoded[1]};
}
const fixtures=[];
for(const [w,h,kind,dpi] of [[1003,129,'shadowed',300],[1500,2000,'noise',200],[3072,4080,'shadowed',300],[3072,4080,'document',200]]){
 const {pixels}=makeFixture({width:w,height:h,kind,seed:42});
 const r=await createRuntime({budgetBytes}).run(ctx=>optimizedPipeline(pixels,w,h,ctx,{...params,...configs['5.1-P32']}));
 fixtures.push({w,h,kind,dpi,png:r.output.blob});
}
const results=[];
for(const pages of [...fixtures.map(p=>[p]),[fixtures[0],fixtures[2],fixtures[1]]]){
 const samples={baseline:[],packed:[]},sizeSamples={baseline:[],packed:[]};let parity;
 for(let round=0;round<7;round++){
  const outputs={};
  for(const mode of round%2?['packed','baseline']:['baseline','packed']){
   global.gc?.();const start=performance.now();
   outputs[mode]=await (mode==='baseline'?baseline(pages):writePackedPdf(pages));
   const ms=performance.now()-start;
   if(round){samples[mode].push(ms);sizeSamples[mode].push(outputs[mode].size);}
  }
  parity=await verify(outputs.baseline,outputs.packed,pages);
 }
 const sizes=Object.fromEntries(Object.entries(sizeSamples).map(([k,v])=>[k,quantile(v,.5)]));
 const row={pages:pages.map(({w,h,kind,dpi,png})=>({w,h,kind,dpi,pngBytes:png.size})),sizes,sizeSamples,parity,samples,summary:Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,{medianMs:quantile(v,.5),iqrMs:quantile(v,.75)-quantile(v,.25)}]))};
 results.push(row);console.log('ALPHA5_PDF '+JSON.stringify(row));
}
await writeFile('alpha5-pdf-benchmark.json',JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,timing:'PDF embedding and serialization only; scanner and parity outside timing; six measured rounds, alternating order; GC requested outside timing; no physical memory measurement',results},null,2));
