import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {encodeOptimizedPng,planPngExport} from '../competitive/build51-png.js';
import {writePackedPdf} from './writer.js';
import {verifyPackedPdf} from './verify-packed.js';
const lib=createRequire(import.meta.url)(resolve(process.argv[2])),pages=[];
for(let i=0;i<100;i++){
 const w=257+i,h=129+(i%7),dpi=[150,200,300][i%3],plan=planPngExport(w,h,1);
 async function* blocks(){for(let y=0;y<h;y+=plan.rowsPerBlock){const n=Math.min(plan.rowsPerBlock,h-y),b=new Uint8Array(n*plan.rowBytes);for(let j=0;j<n;j++)for(let x=0;x<w;x++)if((x+3*(y+j)+i)%7<3)b[j*plan.rowBytes+1+(x>>3)]|=128>>(x%8);yield b;}}
 const {blob:png}=await encodeOptimizedPng(blocks(),w,h,{bitDepth:1});pages.push({png,w,h,dpi});
}
for(const count of [10,30,50,100]){
 const start=performance.now(),pdf=await writePackedPdf(pages.slice(0,count)),bytes=new Uint8Array(await pdf.arrayBuffer()),ms=performance.now()-start;
 const parity=await verifyPackedPdf(bytes,pages.slice(0,count),lib);assert.equal(parity.mismatches,0);
 await writeFile('/tmp/cupe-stress-'+count+'.pdf',bytes);
 console.log('ALPHA5_STRESS '+JSON.stringify({count,ms,pdfBytes:bytes.length,pixels:parity.pixels,mismatches:parity.mismatches}));
}
await assert.rejects(writePackedPdf([...pages,pages[0]]),/Invalid page count/);
