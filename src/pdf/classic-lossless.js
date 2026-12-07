// Experimental, narrow classic-xref subset. Existing parser supplied by trusted lab.
import {compressWithPolicy} from './compression-policy.js';
const MiB=1048576,MAX_BYTES=16*MiB,MAX_OBJECTS=2000,MAX_PAGES=100;
const ascii=s=>new TextEncoder().encode(s),latin=new TextDecoder('latin1');
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const bad=()=>{throw new Error('Unsupported classic PDF structure');};
const keys=new Set(('Type Subtype Pages Kids Count Parent MediaBox CropBox Rotate Resources Contents Font XObject ProcSet BaseFont Encoding Width Height ColorSpace BitsPerComponent Filter DecodeParms Predictor Colors Columns Length Decode Interpolate Producer Creator Title Author Subject Keywords CreationDate ModDate Trapped').split(' '));
const types=new Set(['/Catalog','/Pages','/Page','/Font','/XObject']);
const subtypes=new Set(['/Type1','/Image']);
function classic(bytes){
 const s=latin.decode(bytes);if(!/^%PDF-1\.[4-7](?:\r?\n)/.test(s))bad();
 const m=/startxref\s+(\d+)\s+%%EOF[ \t\r\n]*$/.exec(s);if(!m)bad();
 const x=Number(m[1]);if(!Number.isSafeInteger(x)||x<9||x>=m.index)bad();
 const tail=s.slice(x,m.index),head=/^xref\r?\n0 (\d+)\r?\n/.exec(tail);if(!head)bad();
 const n=+head[1];if(n<3||n>MAX_OBJECTS+1)bad();
 let pos=head[0].length;const offsets=[0];
 for(let i=0;i<n;i++){const line=/^(\d{10}) (\d{5}) ([fn])[ \t]*\r?\n/.exec(tail.slice(pos));if(!line)bad();pos+=line[0].length;if(i===0){if(line[1]!=='0000000000'||line[2]!=='65535'||line[3]!=='f')bad();}else{const v=+line[1];if(line[2]!=='00000'||line[3]!=='n'||v<=0||v>=x)bad();offsets.push(v);}}
 const trailer=tail.slice(pos);if(!/^trailer\s*<<[\s\S]*>>\s*$/.test(trailer))bad();
 // Only Root, Size, optional Info and hexadecimal ID. No incremental xrefs or encryption.
 let t=trailer.replace(/^trailer\s*<<|>>\s*$/g,'').trim(),seen=new Set();
 while(t){const a=/^\/(Size|Root|Info|ID)\s+(?:(\d+\s+0\s+R)|(\d+)|(\[\s*<[0-9a-fA-F]+>\s*<[0-9a-fA-F]+>\s*\]))\s*/.exec(t);if(!a||seen.has(a[1]))bad();seen.add(a[1]);if(a[1]==='Size'?(!a[3]||+a[3]!==n):a[1]==='ID'?!a[4]:(!a[2]||+a[2].split(/\s/)[0]<1||+a[2].split(/\s/)[0]>=n))bad();t=t.slice(a[0].length);}
 if(!seen.has('Root')||!seen.has('Size'))bad();
 const order=offsets.slice(1).map((start,i)=>({id:i+1,start})).sort((a,b)=>a.start-b.start);
 if(!/^%PDF-1\.[4-7]\r?\n(?:%[^\r\n]*\r?\n)?[ \t\r\n]*$/.test(s.slice(0,order[0].start)))bad();
 const objects=new Map();
 for(const [i,o] of order.entries()){const end=order[i+1]?.start??x;if(end<=o.start)bad();const segment=s.slice(o.start,end);if(!segment.startsWith(o.id+' 0 obj')||!new RegExp('^'+o.id+' 0 obj\\s').test(segment)||! /\bendobj[ \t\r\n]*$/.test(segment))bad();
  // Restrict escaped names and stream/object-stream indicators in the dictionary/header, not payload.
  const header=segment.split(/\r?\nstream\r?\n/,1)[0];
  if(/#|\/(?:ObjStm|XRef|Encrypt)(?:[\s/<>()\[\]]|$)/.test(header))bad();
  objects.set(o.id,{start:o.start,end,segment});
 }
 return {objects,order,trailer,header:bytes.subarray(0,order[0].start)};
}
function graph(doc,lib,parsed){
 const {PDFDict,PDFArray,PDFRef,PDFRawStream,PDFName,PDFNumber,PDFString,PDFHexString,PDFBool,PDFNull}=lib;
 const objects=doc.context.enumerateIndirectObjects();if(doc.isEncrypted||objects.length!==parsed.objects.size)bad();
 let visits=0;
 function walk(v,depth=0){if(depth>32||++visits>100000)bad();
  if(v instanceof PDFRef){if(v.generationNumber!==0||!parsed.objects.has(v.objectNumber))bad();return;}
  if(v instanceof PDFRawStream){walk(v.dict,depth+1);return;}
  if(v instanceof PDFDict){for(const [k,x] of v.entries()){const key=k.toString().slice(1);if(!keys.has(key)&&!/^(?:F|Im|Image)\d+$/.test(key))bad();if(key==='Type'&&!types.has(x.toString()))bad();if(key==='Subtype'&&!subtypes.has(x.toString()))bad();walk(x,depth+1);}return;}
  if(v instanceof PDFArray){for(let i=0;i<v.size();i++)walk(v.get(i),depth+1);return;}
  if(v instanceof PDFName||v instanceof PDFNumber||v instanceof PDFString||v instanceof PDFHexString||v instanceof PDFBool||v===PDFNull)return;
  bad();
 }
 for(const [ref,obj] of objects){if(ref.generationNumber!==0||!parsed.objects.has(ref.objectNumber))bad();walk(obj);}
 // Check the page-tree reference graph before invoking the parser's page traversal.
 const name=k=>PDFName.of(k),root=doc.context.lookup(doc.context.trailerInfo.Root);
 if(!(root instanceof PDFDict)||root.get(name('Type'))?.toString()!=='/Catalog')bad();
 const visited=new Set(),leaves=new Set();
 function tree(ref,parent,depth){
  if(!(ref instanceof PDFRef)||depth>32||visited.has(ref.objectNumber))bad();visited.add(ref.objectNumber);
  const node=doc.context.lookup(ref);if(!(node instanceof PDFDict))bad();
  const actualParent=node.get(name('Parent'));
  if(parent?(!(actualParent instanceof PDFRef)||actualParent.toString()!==parent.toString()):actualParent!==undefined)bad();
  const type=node.get(name('Type'))?.toString();
  if(type==='/Page'){if(!parent||leaves.size>=MAX_PAGES)bad();leaves.add(ref.objectNumber);return 1;}
  if(type!=='/Pages')bad();
  const kids=node.get(name('Kids')),count=node.get(name('Count'));if(!(kids instanceof PDFArray)||!(count instanceof PDFNumber)||kids.size()<1||kids.size()>MAX_PAGES)bad();
  let total=0;for(let i=0;i<kids.size();i++)total+=tree(kids.get(i),ref,depth+1);
  if(total!==count.asNumber()||total>MAX_PAGES)bad();return total;
 }
 tree(root.get(name('Pages')),null,0);
 const pages=doc.getPages();if(pages.length<1||pages.length>MAX_PAGES||pages.length!==leaves.size)bad();
 const contents=new Set();
 for(const p of pages){
  const {width,height}=p.getSize();if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width>14400||height>14400)bad();
  const c=p.node.get(PDFName.of('Contents'));if(c===undefined)continue;
  const list=c instanceof PDFArray?Array.from({length:c.size()},(_,i)=>c.get(i)):[c];
  for(const r of list){if(!(r instanceof PDFRef)||!(doc.context.lookup(r) instanceof PDFRawStream))bad();contents.add(r.objectNumber);}
 }
 return {pageCount:pages.length,contents};
}
async function inspect(bytes,lib,signal){
 signal.throwIfAborted();const parsed=classic(bytes);
 const doc=await lib.PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true,ignoreEncryption:false});
 signal.throwIfAborted();return {...parsed,...graph(doc,lib,parsed)};
}
async function deflate(raw){return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());}
async function inflate(raw,max){
 const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),chunks=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();bad();}chunks.push(value);}return new Uint8Array(await new Blob(chunks).arrayBuffer());}finally{reader.releaseLock();}
}
function streamParts(bytes,o,compressed=false){
 const re=compressed?/^(\d+) 0 obj\s*<<\s*\/Length\s+(\d+)\s*\/Filter\s*\/FlateDecode\s*>>\s*stream\r?\n/:/^(\d+) 0 obj\s*<<\s*\/Length\s+(\d+)\s*>>\s*stream\r?\n/;
 const m=re.exec(o.segment);if(!m)return null;const n=+m[2],start=o.start+m[0].length,end=start+n;
 if(!Number.isSafeInteger(n)||n<0||end>o.end||! /^\r?\nendstream\s+endobj\s*$/.test(o.segment.slice(end-o.start)))return null;
 return bytes.subarray(start,end);
}
async function rewrite(bytes,parsed,signal,onProgress){
 const parts=[parsed.header],offsets=[0];let position=parsed.header.length,changed=0;
 for(const [i,o] of parsed.order.entries()){
  signal.throwIfAborted();const obj=parsed.objects.get(o.id);let piece=bytes.subarray(obj.start,obj.end);
  const raw=parsed.contents.has(o.id)?streamParts(bytes,obj):null;
  if(raw&&raw.length>=128){
   const z=await deflate(raw);signal.throwIfAborted();
   const next=new Blob([ascii(o.id+' 0 obj\n<< /Length '+z.length+' /Filter /FlateDecode >>\nstream\n'),z,ascii('\nendstream\nendobj\n\n')]);
   if(next.size<piece.length){piece=next;changed++;}
  }
  offsets[o.id]=position;parts.push(piece);position+=piece instanceof Blob?piece.size:piece.length;onProgress((i+1)/parsed.order.length);
 }
 if(!changed)return new Blob([bytes],{type:'application/pdf'});
 const xref='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+parsed.trailer+'startxref\n'+position+'\n%%EOF\n';
 return new Blob([...parts,ascii(xref)],{type:'application/pdf'});
}
async function validate(source,original,candidate,lib,signal){
 const bytes=new Uint8Array(await candidate.arrayBuffer()),parsed=await inspect(bytes,lib,signal);
 if(parsed.pageCount!==original.pageCount||parsed.trailer!==original.trailer||!same(parsed.header,original.header)||parsed.objects.size!==original.objects.size)return {ok:false};
 for(const [id,a] of original.objects){signal.throwIfAborted();const b=parsed.objects.get(id);if(!b)return {ok:false};
  if(same(source.subarray(a.start,a.end),bytes.subarray(b.start,b.end)))continue;
  if(!original.contents.has(id)||!parsed.contents.has(id))return {ok:false};
  const raw=streamParts(source,a),z=streamParts(bytes,b,true);if(!raw||!z||!same(raw,await inflate(z,raw.length)))return {ok:false};
 }
 return {ok:true,pageCount:parsed.pageCount};
}
// Only source Blob and trusted pinned PDFLib implementation; never UI-supplied verdicts.
export async function compressClassicPdf(source,{lib,signal=new AbortController().signal,onProgress=()=>{}}={}){
 if(!(source instanceof Blob)||!source.size)throw new TypeError('Expected nonempty PDF Blob');
 signal.throwIfAborted();
 const fallback=reason=>({blob:source,selected:'original',reason,sourceBytes:source.size,outputBytes:source.size,targetMet:null,attempts:[]});
 if(source.size>MAX_BYTES)return fallback('source-budget');
 if(!lib?.PDFDocument||typeof CompressionStream!=='function'||typeof DecompressionStream!=='function')return fallback('dependencies-unavailable');
 let bytes,original;
 try{bytes=new Uint8Array(await source.arrayBuffer());original=await inspect(bytes,lib,signal);}catch(e){signal.throwIfAborted();return fallback('unsupported-or-unverified-document');}
 const inspection={status:'supported',encrypted:false,signed:false,hasForms:false,hasAnnotations:false,hasOtherProtectedFeatures:false,pageCount:original.pageCount};
 return compressWithPolicy(source,{inspection,signal,onProgress,maxSourceBytes:MAX_BYTES,maxCandidateBytes:MAX_BYTES,
  adapters:{tidy:(_,o)=>rewrite(bytes,original,o.signal,o.onProgress)},
  validateCandidate:(candidate,o)=>validate(bytes,original,candidate,lib,o.signal)});
}
