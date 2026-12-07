import {writeFile} from 'node:fs/promises';
import {encodeOptimizedPng,planPngExport} from '../competitive/build51-png.js';
import {writePackedPdf} from './writer.js';
const pages=[];
for(const [w,h] of [[13,7],[257,129]]){
 const p=planPngExport(w,h,1);
 async function* blocks(){for(let y=0;y<h;y+=p.rowsPerBlock){const n=Math.min(p.rowsPerBlock,h-y),b=new Uint8Array(n*p.rowBytes);for(let j=0;j<n;j++)for(let x=0;x<w;x++)if((x+y+j)%3===0)b[j*p.rowBytes+1+(x>>3)]|=128>>(x%8);yield b;}}
 const {blob}=await encodeOptimizedPng(blocks(),w,h,{bitDepth:1});pages.push({png:blob,dpi:72});
}
await writeFile('/tmp/cupe-packed.pdf',new Uint8Array(await (await writePackedPdf(pages)).arrayBuffer()));
