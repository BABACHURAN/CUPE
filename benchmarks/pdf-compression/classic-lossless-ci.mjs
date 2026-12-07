import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {writeFile,mkdir} from 'node:fs/promises';
import {compressClassicPdf} from '../../src/pdf/classic-lossless.js';
const lib=createRequire(import.meta.url)(resolve(process.argv[2]));
const dir=process.argv[3]||'/tmp/alpha6-lossless';await mkdir(dir,{recursive:true});
const enc=s=>Buffer.from(s,'ascii'),stream=(s,extra='')=>Buffer.concat([enc('<< /Length '+s.length+' '+extra+' >>\nstream\n'),s,enc('\nendstream')]);
function make(objects,trailer=''){
 const parts=[enc('%PDF-1.4\n%CUPE\n')],offsets=[0];let offset=parts[0].length;
 for(const [i,o] of objects.entries()){const b=Buffer.concat([enc((i+1)+' 0 obj\n'),typeof o==='string'?enc(o):o,enc('\nendobj\n')]);offsets.push(offset);parts.push(b);offset+=b.length;}
 parts.push(enc('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R '+trailer+' >>\nstartxref\n'+offset+'\n%%EOF\n'));return Buffer.concat(parts);
}
const vector=enc('BT /F1 18 Tf 20 180 Td (CUPE searchable text) Tj ET\n'+'0.2 0.4 0.6 rg 20 20 40 50 re f\n'.repeat(300));
const image=Buffer.from(Array.from({length:32*32*3},(_,i)=>(i*29+i%17)%256));
const photo=enc('q 100 0 0 100 30 40 cm /Im1 Do Q\n'+'0 0 0 RG 1 w 1 1 m 2 2 l S\n'.repeat(250));
function objects(catalogExtra='',pageExtra='',content=vector){
 return ['<< /Type /Catalog /Pages 2 0 R '+catalogExtra+' >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
 '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 240] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R '+pageExtra+' >>',
 '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Rotate 90 /Resources << /XObject << /Im1 8 0 R >> >> /Contents 6 0 R >>',
 stream(content),stream(photo),'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
 stream(image,'/Type /XObject /Subtype /Image /Width 32 /Height 32 /ColorSpace /DeviceRGB /BitsPerComponent 8'),
 '<< /Title (CUPE preservation test) /Author (Synthetic fixture) >>'];
}
const source=make(objects(),'/Info 9 0 R /ID [<0123456789abcdef> <0123456789abcdef>]');
const input=new Blob([source],{type:'application/pdf'}),start=performance.now(),out=await compressClassicPdf(input,{lib}),ms=performance.now()-start;
assert.equal(out.selected,'tidy',JSON.stringify(out.attempts));assert.ok(out.outputBytes<input.size);assert.equal(out.attempts[0].status,'accepted');
await writeFile(dir+'/original.pdf',source);await writeFile(dir+'/optimized.pdf',new Uint8Array(await out.blob.arrayBuffer()));
const again=await compressClassicPdf(out.blob,{lib});assert.equal(again.blob,out.blob);assert.equal(again.selected,'original');
const cyclic=objects();cyclic[1]='<< /Type /Pages /Kids [2 0 R] /Count 2 >>';
const wrongCount=objects();wrongCount[1]='<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 3 >>';
const xrefStream=await lib.PDFDocument.create();xrefStream.addPage();const xrefBytes=await xrefStream.save({useObjectStreams:true});
const cases=[
 ['cyclic-page-tree',make(cyclic)],
 ['incorrect-page-count',make(wrongCount)],
 ['xref-stream',xrefBytes],
 ['forms',make(objects('/AcroForm << /Fields [] >>'),'/Info 9 0 R')],
 ['annotation',make(objects('','/Annots []'),'/Info 9 0 R')],
 ['signed-permissions',make(objects('/Perms << /DocMDP 9 0 R >>'),'/Info 9 0 R')],
 ['unknown-catalog',make(objects('/UnknownFeature true'),'/Info 9 0 R')],
 ['encryption-trailer',make(objects(),'/Encrypt 9 0 R')],
 ['incremental-trailer',make(objects(),'/Prev 10')],
 ['broken-xref',Buffer.from(source.toString('latin1').replace(/startxref\n\d+/,'startxref\n1'),'latin1')],
 ['malformed',enc('%PDF-1.4\ninvalid\n%%EOF\n')]
];
for(const [name,b] of cases){const src=new Blob([b]),r=await compressClassicPdf(src,{lib});assert.equal(r.blob,src,name);assert.equal(r.selected,'original',name);console.log('ALPHA6_FALLBACK '+name+' '+r.reason);}
const missing=await compressClassicPdf(input);assert.equal(missing.blob,input);
const ctrl=new AbortController();ctrl.abort();await assert.rejects(compressClassicPdf(input,{lib,signal:ctrl.signal}),{name:'AbortError'});
console.log('ALPHA6_LOSSLESS '+JSON.stringify({sourceBytes:source.length,outputBytes:out.outputBytes,ms,pageCount:2,reductionPct:100*(1-out.outputBytes/source.length),fallbacks:cases.length,secondPassNoGrowth:true}));
