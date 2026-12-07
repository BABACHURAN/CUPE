// Experimental PDF writer for trusted CUPE P32 encoder outputs only.
const ascii = s => new TextEncoder().encode(s);
const MAX_SIDE = 16384, MAX_PAGES = 100, MAX_INPUT = 128 * 1024 * 1024;
async function inspect(blob, signal) {
  if (!(blob instanceof Blob) || blob.size < 45 || blob.size > MAX_INPUT) throw Error("Invalid PNG size");
  const read = async (start, end) => { signal.throwIfAborted(); return new Uint8Array(await blob.slice(start,end).arrayBuffer()); };
  const header = await read(0,33), d = new DataView(header.buffer);
  if (![137,80,78,71,13,10,26,10].every((v,i)=>header[i]===v) ||
      d.getUint32(8)!==13 || String.fromCharCode(...header.subarray(12,16))!=="IHDR" ||
      header[24]!==1 || header[25]!==0 || header[26]!==0 || header[27]!==0 || header[28]!==0) throw Error("Expected CUPE 1-bit grayscale PNG");
  const w=d.getUint32(16), h=d.getUint32(20);
  if (!w || !h || w>MAX_SIDE || h>MAX_SIDE) throw Error("Invalid dimensions");
  const parts=[]; let length=0, pos=33, ended=false;
  while(pos+12<=blob.size) {
    const b=await read(pos,pos+8), n=new DataView(b.buffer).getUint32(0), type=String.fromCharCode(...b.subarray(4));
    if(n>65536 || pos+12+n>blob.size) throw Error("Invalid PNG chunk");
    if(type==="IDAT" && n>0) { parts.push(blob.slice(pos+8,pos+8+n)); length+=n; }
    else if(type==="IEND" && n===0 && pos+12===blob.size) { ended=true; break; }
    else throw Error("Unsupported PNG chunk");
    pos+=12+n;
    if(parts.length>4096) throw Error("Too many chunks");
  }
  if(!ended || !length) throw Error("Missing image data");
  // CRC and inflated data are not verified: only trusted internal encoder output is supported.
  return {w,h,parts,length};
}
export async function writePackedPdf(pages,{signal=new AbortController().signal,onProgress=()=>{}}={}) {
  if(!Array.isArray(pages)||!pages.length||pages.length>MAX_PAGES) throw Error("Invalid page count");
  let total=0;
  for(const p of pages) {
    if(!(p?.png instanceof Blob)||!Number.isFinite(p.dpi)||p.dpi<36||p.dpi>1200) throw Error("Invalid page input");
    total+=p.png.size;
    if(total>MAX_INPUT) throw Error("Input budget exceeded");
  }
  const parts=[], offsets=[0]; let position=0;
  const add=v=>{const b=typeof v==="string"?ascii(v):v; parts.push(b); position+=b instanceof Blob?b.size:b.byteLength;};
  const object=(id,body)=>{offsets[id]=position;add(id+" 0 obj\n"+body+"\nendobj\n");};
  const stream=(id,dict,payload,length)=>{offsets[id]=position;add(id+" 0 obj\n<< "+dict+" /Length "+length+" >>\nstream\n");for(const p of payload)add(p);add("\nendstream\nendobj\n");};
  signal.throwIfAborted(); add("%PDF-1.4\n"); add(Uint8Array.of(37,226,227,207,211,10));
  object(1,"<< /Type /Catalog /Pages 2 0 R >>");
  object(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
  for(let i=0;i<pages.length;i++){
    const p=pages[i], {w,h,parts:payload,length}=await inspect(p.png,signal), id=3+i*3;
    const pw=(w*72/p.dpi).toFixed(6), ph=(h*72/p.dpi).toFixed(6);
    object(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+pw+" "+ph+"] /Resources << /XObject << /Im0 "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>");
    stream(id+1,"/Type /XObject /Subtype /Image /Width "+w+" /Height "+h+" /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 1 /Columns "+w+" >>",payload,length);
    const draw=ascii("q\n"+pw+" 0 0 "+ph+" 0 0 cm\n/Im0 Do\nQ\n");
    stream(id+2,"",[draw],draw.length);onProgress((i+1)/pages.length);signal.throwIfAborted();
  }
  const xref=position;
  add("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
  for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
  add("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  return new Blob(parts,{type:"application/pdf"});
}
