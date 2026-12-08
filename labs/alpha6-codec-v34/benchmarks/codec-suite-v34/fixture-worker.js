// Phone-only synthetic fixture generator. Writes one row at a time to OPFS.
// Exact canonical grammar used by both experimental engines.
self.onmessage=async({data:m})=>{
 let h;
 try{
  if(!Number.isSafeInteger(m.pages)||m.pages<1||m.pages>50||![1024,2660].includes(m.width))throw Error('bad fixture request');
  if(!['noise','smooth','binary','faint','clean'].includes(m.pattern))throw Error('bad pattern');
  const w=m.width,ht=w===1024?1414:3760,pw=595.2,ph=841.92,root=await navigator.storage.getDirectory();
  const dir=await root.getDirectoryHandle(m.name,{create:true}),fh=await dir.getFileHandle('source.pdf',{create:true});
  h=await fh.createSyncAccessHandle();const enc=new TextEncoder(),offsets=[0];let at=0;
  const write=b=>{if(typeof b==='string')b=enc.encode(b);let i=0;while(i<b.length){const n=h.write(b.subarray(i),{at});if(!n)throw Error('short write');i+=n;at+=n;}};
  const obj=(id,body)=>{offsets[id]=at;write(id+' 0 obj\n'+body+'\nendobj\n');};
  write(new Uint8Array([37,80,68,70,45,49,46,52,10,37,226,227,207,211,10]));
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
  const ids=Array.from({length:m.pages},(_,i)=>3+3*i);
  obj(2,'<< /Type /Pages /Count '+m.pages+' /Kids ['+ids.map(i=>i+' 0 R').join(' ')+'] >>');
  const block=new Uint8Array(w*32);
  for(let i=0;i<ids.length;i++){
   const id=ids[i];
   obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im0 '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>');
   const cmd='q '+pw+' 0 0 '+ph+' 0 0 cm /Im0 Do Q\n';
   obj(id+1,'<< /Length '+cmd.length+'  >>\nstream\n'+cmd+'\nendstream');
   offsets[id+2]=at;write((id+2)+' 0 obj\n<< /Length '+w*ht+' /Type /XObject /Subtype /Image /Width '+w+' /Height '+ht+' /ColorSpace /DeviceGray /BitsPerComponent 8  >>\nstream\n');
   let rng=(123456789+i*7919)>>>0;
   for(let y=0;y<ht;y+=32){
    const rows=Math.min(32,ht-y);
    for(let r=0;r<rows;r++)for(let x=0;x<w;x++){
     rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;
     const yy=y+r,ink=yy%79<5&&x>w/12&&x<w*0.9&&((x+i*37+Math.floor(yy/79)*29)%193)<140;
     block[r*w+x]=m.pattern==='clean'?((yy%79===2&&x>w/12&&x<w*.9&&((x+i*37+Math.floor(yy/79)*29)%193)<140)?20:Math.round(232+12*Math.sin(x/70)+7*Math.cos(yy/90))):m.pattern==='noise'?(ink?25+(rng&15):243+(rng&7)):m.pattern==='binary'?(ink?0:255):m.pattern==='smooth'?Math.round(45+100*x/w+90*yy/ht):((ink?25+(rng&7):243+(rng&3))-(yy%137===0&&x>w*.15&&x<w*.85?22:0));
    }
    write(block.subarray(0,rows*w));
   }
   write('\nendstream\nendobj\n');self.postMessage({progress:i+1,total:m.pages});
  }
  const xref=at,n=offsets.length;
  write('xref\n0 '+n+'\n0000000000 65535 f \n'+offsets.slice(1).map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+n+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  h.flush();h.close();h=null;self.postMessage({ok:true,file:await fh.getFile(),width:w,height:ht});
 }catch(e){try{h?.close();}catch{}self.postMessage({ok:false,error:String(e?.message??e)});}
};
