// Multi-page scan -> one PDF. Pages are the scanner's JPEG output, embedded
// as DCTDecode image XObjects (no re-encode). A4 pages, image fit inside.
const $=id=>document.getElementById(id);
const pages=[];
function refresh(){
 $('pageCount').textContent=pages.length?pages.length+' page(s) added':'No pages added yet.';
 const list=$('pageList');list.innerHTML='';
 pages.forEach((pg,i)=>{
  const row=document.createElement('div');
  row.style.cssText='display:flex;gap:8px;align-items:center;margin:6px 0';
  const img=document.createElement('img');img.src=URL.createObjectURL(pg.blob);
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
$('addPage').onclick=async()=>{
 const href=$('saveJpg').hidden?$('save').href:$('saveJpg').href;
 if(!href){$('pageCount').textContent='Scan a page first.';return}
 let blob=await (await fetch(href)).blob();
 const q=Number($('pdfQuality').value);
 if(q<1){const bmp0=await createImageBitmap(blob);const cv=document.createElement('canvas');cv.width=bmp0.width;cv.height=bmp0.height;cv.getContext('2d').drawImage(bmp0,0,0);bmp0.close();blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',q));}
 const bmp=await createImageBitmap(blob);
 pages.push({blob,width:bmp.width,height:bmp.height});
 bmp.close();refresh();
};
$('clearPages').onclick=()=>{pages.length=0;refresh()};
$('downloadPdf').onclick=async()=>{
 const enc=new TextEncoder();const chunks=[];let offset=0;const offsets=[];
 const push=data=>{const b=typeof data==='string'?enc.encode(data):data;chunks.push(b);offset+=b.length};
 push('%PDF-1.4\n');
 const n=pages.length;
 // Objects: 1 catalog, 2 pages, then per page: page, content, image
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
 const pdfBlob=new Blob(chunks,{type:'application/pdf'});window.__cupeLastPdf=pdfBlob;const url=URL.createObjectURL(pdfBlob);
 const a=document.createElement('a');a.href=url;a.download='cupe-scan.pdf';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
};
refresh();

$('sharePdf').onclick=async()=>{
 if(!pages.length)return;
 if(!window.__cupeLastPdf)$('downloadPdf').click();
 const file=new File([window.__cupeLastPdf],'cupe-scan.pdf',{type:'application/pdf'});
 if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:'CUPE scan'})}catch{}}
 else $('pageCount').textContent='Sharing is not supported in this browser. Use Download PDF.';
};
