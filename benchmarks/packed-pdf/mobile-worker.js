import {makeFixture} from '../competitive/fixtures.js';
import {createRuntime} from '../../src/core/runtime.js';
import {optimizedPipeline,configs} from '../competitive/build51-runner.js';
import {writePackedPdf} from './writer.js';
import './toolbox-pdf-lib.js';
const lib=globalThis.PDFLib;
const median=a=>{const s=[...a].sort((x,y)=>x-y),i=(s.length-1)/2;return (s[Math.floor(i)]+s[Math.ceil(i)])/2;};
async function baseline(pages){
 const doc=await lib.PDFDocument.create();
 for(const {png,w,h,dpi} of pages){const im=await doc.embedPng(await png.arrayBuffer()),pw=w*72/dpi,ph=h*72/dpi;doc.addPage([pw,ph]).drawImage(im,{x:0,y:0,width:pw,height:ph});}
 return new Blob([await doc.save()],{type:'application/pdf'});
}
async function verify(outputs,pages){
 const {PDFDocument,PDFName,PDFDict,PDFRawStream,PDFNumber}=lib;
 const docs=await Promise.all(['baseline','packed'].map(async k=>PDFDocument.load(await outputs[k].arrayBuffer())));
 let pixels=0;
 for(const d of docs)if(d.getPageCount()!==pages.length)throw Error('Page count mismatch');
 for(const [i,{w,h,dpi}] of pages.entries()){
  const data=[];
  for(const [j,d] of docs.entries()){
   const p=d.getPage(i);if(Math.abs(p.getWidth()-w*72/dpi)>1e-5||Math.abs(p.getHeight()-h*72/dpi)>1e-5)throw Error('Geometry mismatch');
   const entries=p.node.Resources().lookup(PDFName.of('XObject'),PDFDict).entries();if(entries.length!==1)throw Error('Image count mismatch');
   const stream=d.context.lookup(entries[0][1],PDFRawStream),dict=stream.dict;
   const num=k=>dict.lookup(PDFName.of(k),PDFNumber).asNumber(),name=k=>dict.lookup(PDFName.of(k),PDFName).toString();
   if(num('Width')!==w||num('Height')!==h||num('BitsPerComponent')!==(j?1:8)||name('ColorSpace')!==(j?'/DeviceGray':'/DeviceRGB')||name('Filter')!=='/FlateDecode')throw Error('Image format mismatch');
   data.push(new Uint8Array(await new Response(new Blob([stream.getContents()]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()));
  }
  const [rgb,packed]=data,stride=Math.ceil(w/8)+1;if(rgb.length!==3*w*h||packed.length!==stride*h)throw Error('Stream length mismatch');
  for(let y=0;y<h;y++){if(packed[y*stride]!==0)throw Error('Unexpected filter');for(let x=0;x<w;x++){const v=255*((packed[y*stride+1+(x>>3)]>>(7-x%8))&1),k=3*(y*w+x);if(rgb[k]!==v||rgb[k+1]!==v||rgb[k+2]!==v)throw Error('Pixel mismatch');}}
  pixels+=w*h;
 }
 return {pixels,mismatches:0};
}
self.onmessage=async({data:{size,kind,runs,count,offset}})=>{
 try{
 if(!lib)throw Error('Pinned PDF library not loaded');
 if(!['1003x129','1500x2000','3072x4080'].includes(size)||!['shadowed','document','noise'].includes(kind)||![4,6].includes(runs)||![1,3].includes(count)||![0,1].includes(offset))throw Error('Invalid settings');
 const [w,h]=size.split('x').map(Number),budgetBytes=67108864,pages=[];
 for(let i=0;i<count;i++){self.postMessage({status:'Preparing page '+(i+1),progress:0});const {pixels}=makeFixture({width:w,height:h,kind,seed:42+i});const r=await createRuntime({budgetBytes}).run(ctx=>optimizedPipeline(pixels,w,h,ctx,{radius:15,k:.2,R:128,budgetBytes,...configs['5.1-P32']}));pages.push({w,h,dpi:300,png:r.output.blob});}
 const report={revision:'alpha5-build1-mobile',environment:{userAgent:navigator.userAgent,deviceMemoryGiB:navigator.deviceMemory??null,hardwareConcurrency:navigator.hardwareConcurrency??null},fixture:{size,kind,count,dpi:300,seeds:pages.map((_,i)=>42+i)},runs,offset,rounds:[],note:'PDF embedding + Blob serialization only. Scanner and parity excluded. No physical RAM measurement. Verification allocates decoded images; start small.',complete:false};
 for(let i=0;i<=runs;i++){
 const order=(i+offset)%2?['packed','baseline']:['baseline','packed'],outputs={},row={phase:i?'measured':'warmup',order,samples:{}};
 for(const mode of order){self.postMessage({status:'Round '+i+' · '+mode,progress:(i*2+Object.keys(row.samples).length)/((runs+1)*2)});const start=performance.now();outputs[mode]=await(mode==='baseline'?baseline(pages):writePackedPdf(pages));row.samples[mode]={ms:performance.now()-start,bytes:outputs[mode].size};}
 self.postMessage({status:'Verifying exact pixels · round '+i,progress:(i+1)/(runs+1)});row.parity=await verify(outputs,pages);report.rounds.push(row);
 }
 const measured=report.rounds.slice(1);report.summary=Object.fromEntries(['baseline','packed'].map(k=>[k,{medianMs:median(measured.map(r=>r.samples[k].ms)),medianBytes:median(measured.map(r=>r.samples[k].bytes))}]));report.complete=true;self.postMessage({report});
 }catch(e){self.postMessage({error:String(e?.stack??e)});}
};
