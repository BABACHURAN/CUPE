// Bounded-memory multi-page PDF writer.
// Page JPEGs are passed to the output Blob by reference as parts; page bytes
// are never read into ArrayBuffers, so building the PDF does not copy page
// data into JS memory. Only small text objects are encoded.
// pages: [{blob, width, height}] where blob is a JPEG.
export function buildPdfBlob(pages){
 const enc=new TextEncoder();const parts=[];let offset=0;const offsets=[];
 const pushText=s=>{const b=enc.encode(s);parts.push(b);offset+=b.length};
 const pushBlob=b=>{parts.push(b);offset+=b.size};
 pushText('%PDF-1.4\n');
 const n=pages.length;
 const pageIds=pages.map((_,i)=>3+i*3);
 const writeObj=(id,body)=>{offsets[id]=offset;pushText(id+' 0 obj\n'+body+'\nendobj\n')};
 writeObj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 writeObj(2,'<< /Type /Pages /Kids ['+pageIds.map(id=>id+' 0 R').join(' ')+'] /Count '+n+' >>');
 for(let i=0;i<n;i++){
  const {blob,width,height}=pages[i];
  const pageId=pageIds[i],contentId=pageId+1,imageId=pageId+2;
  const pw=595.28,ph=841.89,margin=24;
  const scale=Math.min((pw-2*margin)/width,(ph-2*margin)/height);
  const dw=Math.round(width*scale*100)/100,dh=Math.round(height*scale*100)/100;
  const x=Math.round((pw-dw)/2*100)/100,y=Math.round((ph-dh)/2*100)/100;
  writeObj(pageId,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im'+i+' '+imageId+' 0 R >> >> /Contents '+contentId+' 0 R >>');
  const content='q '+dw+' 0 0 '+dh+' '+x+' '+y+' cm /Im'+i+' Do Q';
  writeObj(contentId,'<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream');
  offsets[imageId]=offset;
  pushText(imageId+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+blob.size+' >>\nstream\n');
  pushBlob(blob);
  pushText('\nendstream\nendobj\n');
 }
 const xref=offset;const total=3+n*3;
 let tail='xref\n0 '+total+'\n0000000000 65535 f \n';
 for(let id=1;id<total;id++)tail+=String(offsets[id]).padStart(10,'0')+' 00000 n \n';
 tail+='trailer\n<< /Size '+total+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
 pushText(tail);
 return new Blob(parts,{type:'application/pdf'});
}
