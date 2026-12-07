// Validation only. Not part of the frozen writer or timed embedding path.
async function inflate(parts){
 return new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
}
async function pngRows(png,w,h){
 const bytes=new Uint8Array(await png.arrayBuffer()),dv=new DataView(bytes.buffer),parts=[];
 if(bytes.length<33||dv.getUint32(16)!==w||dv.getUint32(20)!==h||bytes[24]!==1||bytes[25]!==0||bytes[28]!==0)throw Error('Unexpected P32 header');
 let end=false;
 for(let i=8;i+12<=bytes.length;){const n=dv.getUint32(i),t=String.fromCharCode(...bytes.subarray(i+4,i+8));if(i+12+n>bytes.length)throw Error('Truncated PNG');if(t==='IDAT')parts.push(bytes.subarray(i+8,i+8+n));i+=12+n;if(t==='IEND'){end=i===bytes.length;break;}}
 if(!end||!parts.length)throw Error('Incomplete PNG');
 return inflate(parts);
}
export async function verifyPackedPdf(pdfBytes,pages,lib,onProgress=()=>{}){
 const {PDFDocument,PDFName,PDFDict,PDFRawStream,PDFNumber}=lib,doc=await PDFDocument.load(pdfBytes,{updateMetadata:false});
 if(doc.getPageCount()!==pages.length)throw Error('Page count mismatch');
 let pixels=0;const results=[];
 for(const [i,{w,h,dpi,png}] of pages.entries()){
  const page=doc.getPage(i);
  if(Math.abs(page.getWidth()-w*72/dpi)>1e-5||Math.abs(page.getHeight()-h*72/dpi)>1e-5)throw Error('Page geometry mismatch '+(i+1));
  const entries=page.node.Resources().lookup(PDFName.of('XObject'),PDFDict).entries();if(entries.length!==1)throw Error('Image count mismatch');
  const stream=doc.context.lookup(entries[0][1],PDFRawStream),d=stream.dict,num=(dict,k)=>dict.lookup(PDFName.of(k),PDFNumber).asNumber(),name=k=>d.lookup(PDFName.of(k),PDFName).toString();
  if(name('Subtype')!=='/Image'||name('ColorSpace')!=='/DeviceGray'||name('Filter')!=='/FlateDecode'||num(d,'Width')!==w||num(d,'Height')!==h||num(d,'BitsPerComponent')!==1||d.has(PDFName.of('Decode'))||d.has(PDFName.of('SMask')))throw Error('PDF image contract mismatch');
  const pred=d.lookup(PDFName.of('DecodeParms'),PDFDict);
  if(num(pred,'Predictor')!==15||num(pred,'Colors')!==1||num(pred,'BitsPerComponent')!==1||num(pred,'Columns')!==w)throw Error('Predictor mismatch');
  const expected=await pngRows(png,w,h),actual=await inflate([stream.getContents()]),stride=Math.ceil(w/8)+1;
  if(expected.length!==stride*h||actual.length!==expected.length)throw Error('Inflated stream length mismatch');
  for(let y=0;y<h;y++){const start=y*stride;if(expected[start]!==0||actual[start]!==0)throw Error('Unexpected filter');for(let x=1;x<stride;x++)if(expected[start+x]!==actual[start+x])throw Error('Decoded sample mismatch on page '+(i+1));if(w%8&&(actual[start+stride-1]&((1<<(8-w%8))-1)))throw Error('Nonzero row padding');}
  pixels+=w*h;results.push({page:i+1,width:w,height:h,dpi,pixels:w*h,pngBytes:png.size,decodedBytes:actual.length,mismatches:0});onProgress((i+1)/pages.length);
 }
 return {pageCount:pages.length,pixels,mismatches:0,pages:results};
}
