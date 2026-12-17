// Batch image resize on the CUPE Core budget. Sequential, bounded:
// one image decoded at a time, lease released after each encode.
import {createBudget,CORE_API_VERSION} from '../combined/src/core/index.js';
const $=id=>document.getElementById(id);
const budget=createBudget(96*1024*1024);
$('files').onchange=()=>{$('run').disabled=!$('files').files.length;
 $('state').textContent=$('files').files.length+' image(s) selected.'};
$('run').onclick=async()=>{
 const files=[...$('files').files],maxSide=Number($('maxSide').value),quality=Number($('quality').value);
 const list=$('results');list.innerHTML='';$('run').disabled=true;
 let before=0,after=0,done=0;
 for(const file of files){
  $('state').textContent='Processing '+(done+1)+' / '+files.length+' — '+file.name;
  try{
   const bmp=await createImageBitmap(file);
   const lease=budget.reserve(bmp.width*bmp.height*4);
   try{
    const scale=Math.min(1,maxSide/Math.max(bmp.width,bmp.height));
    const w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale));
    const cv=document.createElement('canvas');cv.width=w;cv.height=h;
    cv.getContext('2d').drawImage(bmp,0,0,w,h);
    let blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',quality));
    let kept=false;
    if(scale>=1&&blob.size>=file.size){blob=file;kept=true}
    before+=file.size;after+=blob.size;done++;
    const row=document.createElement('div');
    row.style.cssText='display:flex;gap:10px;align-items:center;margin:8px 0;flex-wrap:wrap';
    const img=document.createElement('img');img.src=URL.createObjectURL(blob);
    img.style.cssText='width:56px;height:56px;object-fit:cover;border-radius:8px;border:1px solid var(--line)';
    const label=document.createElement('span');
    label.textContent=file.name+' · '+bmp.width+'×'+bmp.height+' → '+w+'×'+h+' · '+Math.round(file.size/1024)+' KB → '+Math.round(blob.size/1024)+' KB'+(kept?' · original kept (already smaller)':'');
    const a=document.createElement('a');a.href=img.src;a.download=file.name.replace(/\.[^.]+$/,'')+'-cupe.jpg';
    a.textContent='Download';a.className='action';
    row.append(img,label,a);list.append(row);
   }finally{lease.release();bmp.close()}
  }catch(e){
   const row=document.createElement('p');row.textContent=file.name+' — skipped: '+e.message;list.append(row);
  }
 }
 $('state').textContent='Done: '+done+' image(s) · '+Math.round(before/1024)+' KB → '+Math.round(after/1024)+' KB'+
  (before?' ('+Math.round((1-after/before)*100)+'% smaller)':'')+' · Core '+CORE_API_VERSION+
  ' · budget peak '+(budget.peak/1048576).toFixed(1)+' MiB (tracked bytes, not RAM)';
 $('run').disabled=false;
};
