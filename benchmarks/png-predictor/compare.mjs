import {encodePredictor,verifyPredictor} from '../../src/pdf/png-predictor.js';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const out=process.argv[2]??'predictor-evidence';await mkdir(out,{recursive:true});
const rows=[];
function pdf(payload,{width,height,colors,predictor}){
 const parts=[],offsets=[0];let pos=0;
 function push(v){const b=typeof v==='string'?Buffer.from(v):Buffer.from(v);parts.push(b);pos+=b.length;}
 function obj(id,v){offsets[id]=pos;push(id+' 0 obj\n'+v+'\nendobj\n');}
 push(Buffer.from([37,80,68,70,45,49,46,52,10,37,226,227,207,211,10]));
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2 841.92] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>');
 const cmd='q 595.2 0 0 841.92 0 0 cm /Im0 Do Q\n';obj(4,'<< /Length '+cmd.length+' >>\nstream\n'+cmd+'\nendstream');
 const filter=predictor===0?'':predictor===1?' /Filter /FlateDecode':' /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors '+colors+' /BitsPerComponent 8 /Columns '+width+' >>';
 offsets[5]=pos;push('5 0 obj\n<< /Length '+payload.length+' /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /'+(colors===1?'DeviceGray':'DeviceRGB')+' /BitsPerComponent 8'+filter+' >>\nstream\n');push(payload);push('\nendstream\nendobj\n');
 const x=pos;push('xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF\n');
 return Buffer.concat(parts);
}
for(const kind of ['phone-noise','smooth','text','random','rgb']){
 const colors=kind==='rgb'?3:1,width=colors===3?1536:2660,height=colors===3?2048:3760;
 const data=new Uint8Array(width*height*colors);let rng=123456789;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<colors;c++){
  rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;
  const ink=y%79<5&&x>width/12&&x<width*.9&&((x+Math.floor(y/79)*29)%193)<140;
  data[(y*width+x)*colors+c]=kind==='phone-noise'?(ink?25+(rng&15):243+(rng&7)):kind==='smooth'?Math.floor((x/width+y/height)*100)+25:kind==='text'?(ink?25:247):kind==='random'?rng&255:Math.floor(x/width*100+y/height*100+c*20);
 }
 const opts={width,height,colors},raw=new Blob([data]);
 await writeFile(join(out,kind+'-raw.pdf'),pdf(data,{...opts,predictor:0}));
 const order=['plain','sub','up','adaptive'];
 for(const mode of order){
  const t=performance.now(),r=await encodePredictor(raw,{...opts,mode});const encodeMs=performance.now()-t;
  assert.ok(r);const v=performance.now();assert.equal(await verifyPredictor(raw,r,opts),true);const verifyMs=performance.now()-v;
  const file=pdf(new Uint8Array(await r.blob.arrayBuffer()),{...opts,predictor:r.predictor});
  await writeFile(join(out,kind+'-'+mode+'.pdf'),file);
  const row={kind,mode,width,height,colors,sourceBytes:raw.size,payloadBytes:r.blob.size,pdfBytes:file.length,encodeMs,verifyMs,filters:r.filters};rows.push(row);console.log('PREDICTOR_RESULT '+JSON.stringify(row));
 }
}
await writeFile(join(out,'results.json'),JSON.stringify(rows,null,2));
