// Multi-page scan -> one PDF. Pages are always stored as JPEG and embedded
// as DCTDecode image XObjects. A4 pages, image fit inside.
// Guards: max 50 pages, max 64 MiB total page bytes.
import {buildPdfBlob} from './pdf-writer.js';
import {createBudget} from '../../index.js';
const $=id=>document.getElementById(id);
const pages=[];
const MAX_PAGES=50;
const budget=createBudget(64*1024*1024); // Core budget guards total page bytes
let thumbUrls=[];
function refresh(){
 $('pageCount').textContent=pages.length?pages.length+' page(s) added · '+(budget.used/1048576).toFixed(2)+' MiB of 64 MiB budget':'No pages added yet.';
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
  del.onclick=()=>{pages[i].lease.release();pages.splice(i,1);refresh()};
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
 try{page.lease=budget.reserve(page.blob.size)}
 catch{$('pageCount').textContent='Total page size limit reached (64 MiB). Download this PDF first.';return}
 pages.push(page);refresh();
};
$('clearPages').onclick=()=>{pages.forEach(p=>p.lease.release());pages.length=0;refresh()};
$('downloadPdf').onclick=async()=>{
 if(!pages.length)return;
 const url=URL.createObjectURL(buildPdfBlob(pages));
 const a=document.createElement('a');a.href=url;a.download='cupe-scan.pdf';a.click();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
};
$('sharePdf').onclick=async()=>{
 if(!pages.length)return;
 const file=new File([buildPdfBlob(pages)],'cupe-scan.pdf',{type:'application/pdf'});
 if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:'CUPE scan'})}catch{}}
 else $('pageCount').textContent='Sharing is not supported in this browser. Use Download PDF.';
};
refresh();
