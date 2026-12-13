// Multi-page scan -> one PDF. Pages are always stored as JPEG and embedded
// as DCTDecode image XObjects. A4 pages, image fit inside.
// Guards: max 50 pages, max 64 MiB total page bytes.
const $=id=>document.getElementById(id);
const pages=[];
const MAX_PAGES=50, MAX_TOTAL_BYTES=64*1024*1024;
let thumbUrls=[];
function refresh(){
 $('pageCount').textContent=pages.length?pages.length+' page(s) added':'No pages added yet.';
 thumbUrls.forEach(u=>URL.revokeObjectURL(u));thumbUrls=[];
 const list=$('pageList');list.innerHTML='';
 pages.forEach((pg,i)=>{
  const row=document.createElement('div');
  row.style.cssText='display:flex;gap:8px;align-items:center;margin:6px 0';
  const img=document.createElement('img');
  const url=URL.createObjectURL(pg.blob);thumbUrls.push(url);img.src=url;
  img.style.cssText='width:48px;height:64px;object-fit:cover;border-radius:6px;border:1px solid var(--line)';
  const label=document.createElement('span');label.textContent='Page '+(i+1)+' · '+Math.round(pg.blob.size/1024)+' KB';
  const up=document.createElement('button');up.type='button';up.textContent='Up';up.disabled=!i;
  up.onclick=()=>{[pages[i-1],pages[i]]=[pages[i],pages[i-1]];refresh()};
  const del=document.createElement('button');del.type='button';del.textContent='Delete';
  del.onclick=()=>{pages.splice(i,1);refresh()};
  row.append(img,label,up,del);list.append(row);
 });
 $('downloadPdf').disabled=!pages.length;$('sharePdf').disabled=!pages.length;
 $('clearPages').disabled=!pages.length;
}
async function toJpeg(blob,quality){
 const bmp=await createImageBitmap(blob);
 const cv=document.createElement('canvas');cv.width=bmp.width;cv.height=bmp.height;
 cv.getContext('2d').drawImage(bmp,0,0);
 const out=await new Promise(r=>cv.toBlob(r,'image/jpeg',quality));
 return {blob:out,width:bmp.width,height:bmp.height};
}
$('addPage').onclick=async()=>{
 if(pages.length>=MAX_PAGES){$('pageCount').textContent='Page limit reached ('+MAX_PAGES+').';return}
 // High uses the original PNG scan; Balanced/Extreme use the JPEG when present.
 const quality=Number($('pdfQuality').value);
 const href=quality>=1?$('save').href:($('saveJpg').hidden?$('save').href:$('saveJpg').href);
 if(!href){$('pageCount').textContent='Scan a page first.';return}
 const source=await (await fetch(href)).blob();
 const page=await toJpeg(source,quality>=1?0.95:quality);
 const total=pages.reduce((sum,p)=>sum+p.blob.size,0)+page.blob.size;
 if(total>MAX_TOTAL_BYTES){$('pageCount').textContent='Total page size limit reached (64 MiB). Download this PDF first.';return}
 pages.push(page);refresh();
};
$('clearPages').onclick=()=>{pages.length=0;refresh()};
async function buildPdf(){
 const enc=new TextEncoder();const chunks=[];let offset=0;const offsets=[];
 const push=data=>{const b=typeof data==='string'?enc.encode(data):data;chunks.push(b);offset+=b.length};
 push('%PDF-1.4\n');
 const n=pages.length;
 const pageIds=pages.map((_,i)=>3+i*3);
 const writeObj=(id,body)=>{offsets[id]=offset;push(id+' 0 obj\n');push(body);push('\nendobj\n')};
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
  const bytes=new Uint8Array(await blob.arrayBuffer());
  offsets[imageId]=offset;
  push(imageId+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.length+' >>\nstream\n');
  push(bytes);push('\nendstream\nendobj\n');
 }
 const xref=offset;const total=3+n*3;
 push('xref\n0 '+total+'\n0000000000 65535 f \n');
 for(let id=1;id<total;id++)push(String(offsets[id]).padStart(10,'0')+' 00000 n \n');
 push('trailer\n<< /Size '+total+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF');
 return new Blob(chunks,{type:'application/pdf'});
}
$('downloadPdf').onclick=async()=>{
 if(!pages.length)return;
 const url=URL.createObjectURL(await buildPdf());
 const a=document.createElement('a');a.href=url;a.download='cupe-scan.pdf';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
};
$('sharePdf').onclick=async()=>{
 if(!pages.length)return;
 const file=new File([await buildPdf()],'cupe-scan.pdf',{type:'application/pdf'});
 if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:'CUPE scan'})}catch{}}
 else $('pageCount').textContent='Sharing is not supported in this browser. Use Download PDF.';
};
refresh();
