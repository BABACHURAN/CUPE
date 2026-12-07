// Compatibility gate for the exact pdf-lib bundle already used by Toolbox.
// The library is supplied by CI, verified against the frozen Toolbox asset hash.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {inflateSync} from "node:zlib";
import {makeFixture} from "./fixtures.js";
import {createRuntime} from "../../src/core/runtime.js";
import {sauvolaRolling} from "../../src/image/sauvola.js";
import {optimizedPipeline,configs} from "./build51-runner.js";
const require=createRequire(import.meta.url);
const {PDFDocument,PDFName,PDFDict,PDFRawStream,PDFNumber}=require(resolve(process.argv[2]));
const budgetBytes=67108864,params={radius:15,k:.2,R:128,budgetBytes};
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
async function checkPdf(blob,w,h,expected,dpi){
 const doc=await PDFDocument.create(),image=await doc.embedPng(await blob.arrayBuffer());
 assert.equal(image.width,w);assert.equal(image.height,h);
 const pw=w/dpi*72,ph=h/dpi*72,page=doc.addPage([pw,ph]);page.drawImage(image,{x:0,y:0,width:pw,height:ph});
 const bytes=await doc.save(),loaded=await PDFDocument.load(bytes);
 assert.equal(loaded.getPageCount(),1);
 const p=loaded.getPage(0);assert.ok(Math.abs(p.getWidth()-pw)<1e-6);assert.ok(Math.abs(p.getHeight()-ph)<1e-6);
 const xo=p.node.Resources().lookup(PDFName.of("XObject"),PDFDict),entries=xo.entries();assert.equal(entries.length,1);
 const stream=loaded.context.lookup(entries[0][1],PDFRawStream),d=stream.dict;
 const num=k=>d.lookup(PDFName.of(k),PDFNumber).asNumber();
 const name=k=>d.lookup(PDFName.of(k),PDFName).toString();
 assert.equal(name("Subtype"),"/Image");assert.equal(num("Width"),w);assert.equal(num("Height"),h);
 assert.equal(name("Filter"),"/FlateDecode");assert.ok(!d.has(PDFName.of("SMask")),"Unexpected alpha mask");
 assert.ok(!d.has(PDFName.of("DecodeParms")),"Unexpected predictor");assert.ok(!d.has(PDFName.of("Decode")),"Unexpected decode mapping");
 const bits=num("BitsPerComponent"),color=name("ColorSpace"),raw=inflateSync(stream.getContents());
 const channels=color==="/DeviceRGB"?3:color==="/DeviceGray"?1:0;assert.ok(channels);
 assert.ok(bits===8||(bits===1&&channels===1));
 const stride=Math.ceil(w*channels*bits/8);assert.equal(raw.length,stride*h);
 let mismatch=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const target=expected[y*w+x];if(bits===1){if((((raw[y*stride+(x>>>3)]>>>(7-(x&7)))&1)*255)!==target)mismatch++;}
  else{const o=y*stride+x*channels;for(let c=0;c<channels;c++){if(raw[o+c]!==target){mismatch++;break;}}}
 }
 assert.equal(mismatch,0);
 return {pngBytes:blob.size,pdfBytes:bytes.length,pdfImageBits:bits,pdfColorSpace:color,pdfImageRawBytes:raw.length,pdfImageRawSha256:sha(raw),pixels:w*h,mismatch};
}
const results=[];
for(const [w,h,kind,dpi] of [[1003,129,"shadowed",300],[1500,2000,"noise",200],[3072,4080,"shadowed",300],[3072,4080,"document",200]]){
 const {pixels}=makeFixture({width:w,height:h,kind,seed:42});
 const expected=(await createRuntime({budgetBytes}).run(ctx=>sauvolaRolling(pixels,w,h,ctx,params))).output;
 const row={w,h,kind,dpi,results:{}};
 for(const name of ["5.1-Y16","5.1-P32"]){
  const r=await createRuntime({budgetBytes}).run(ctx=>optimizedPipeline(pixels,w,h,ctx,{...params,...configs[name]}));
  row.results[name]=await checkPdf(r.output.blob,w,h,expected,dpi);
 }
 results.push(row);console.log("B51_PDF_COMPAT "+JSON.stringify(row));
}
console.log("B51_PDF_TOTAL "+JSON.stringify({cases:results.length*2,pixels:results.reduce((n,r)=>n+2*r.w*r.h,0),mismatches:0}));
