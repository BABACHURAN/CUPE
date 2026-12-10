// Browser-compatible conservative automatic MRC prototype. Grayscale, 4x4 blocks.
// Exact mask geometry, reduced-resolution Flate background. No RGBA canvases.
// Reject if the reconstructed image has >5 levels error anywhere or PSNR <35.
// NOT a general document parser, not a production compressor.
const enc=new TextEncoder();
const deflate=async a=>new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
export async function segmentMrc(raw,w,h,{signal=new AbortController().signal}={}){
 if(!(raw instanceof Blob)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<4||h<4||w%2||h%2||raw.size!==w*h||raw.size>16*1048576)throw Error('mrc-layout');
 const k=w%4===0&&h%4===0?4:2,bw=w/k,bh=h/k,stride=Math.ceil(w/8),bg=new Uint8Array(bw*bh),mask=new Uint8Array(stride*h);
 let count=0,sum=0,light=0;
 for(let y=0;y<h;y+=k){signal.throwIfAborted();const a=new Uint8Array(await raw.slice(y*w,(y+k)*w).arrayBuffer());
  for(let x=0;x<w;x+=k){let n=0,s=0;for(let r=0;r<k;r++)for(let c=0;c<k;c++){const v=a[r*w+x+c];if(v<=80){mask[(y+r)*stride+((x+c)>>3)]|=128>>((x+c)&7);count++;sum+=v;}else if(v>=180){n++;s+=v;light++;}else return {reason:'ambiguous-tone'};}
   if(!n)return {reason:'solid-dark-block'};bg[(y/k)*bw+x/k]=Math.round(s/n);
  }
 }
 if(count/w/h<.001||count/w/h>.25)return {reason:'mask-coverage'};
 const ink=Math.round(sum/count);let mse=0,maxError=0;
 for(let y=0;y<h;y+=k){signal.throwIfAborted();const a=new Uint8Array(await raw.slice(y*w,(y+k)*w).arrayBuffer());for(let r=0;r<k;r++)for(let x=0;x<w;x++){const v=(mask[(y+r)*stride+(x>>3)]&(128>>(x&7)))?ink:bg[y/k*bw+Math.floor(x/k)];const e=Math.abs(v-a[r*w+x]);maxError=Math.max(e,maxError);mse+=e*e;if(e>5)return {reason:'pixel-error',maxError};}}
 const psnr=mse?10*Math.log10(255**2*w*h/mse):null;if(psnr!==null&&psnr<35)return {reason:'psnr',psnr};
 const [background,foreground]=await Promise.all([deflate(bg),deflate(mask)]);signal.throwIfAborted();
 return {background,foreground,ink,width:w,height:h,backgroundWidth:bw,backgroundHeight:bh,psnr,maxError,maskFraction:count/(w*h),blockSize:k,trackedLayerBytes:bg.byteLength+mask.byteLength,trackedBandBytes:k*w};
}
function pdf(w,h,images,commands){
 const parts=[],offsets=[0];let size=0;const add=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);size+=b.byteLength;};
 const obj=(i,...body)=>{offsets[i]=size;add(i+' 0 obj\n');for(const b of body)add(b);add('\nendobj\n');};
 add(new Uint8Array([37,80,68,70,45,49,46,52,10,37,226,227,207,211,10]));
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>');obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << '+images.map((_,i)=>'/I'+i+' '+(5+i)+' 0 R').join(' ')+' >> >> /Contents 4 0 R >>');
 obj(4,'<< /Length '+enc.encode(commands).byteLength+' >>\nstream\n',commands,'\nendstream');
 images.forEach(([data,dict],i)=>obj(5+i,'<< /Type /XObject /Subtype /Image /Length '+data.byteLength+' '+dict+' >>\nstream\n',data,'\nendstream'));
 const at=size;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n');return new Blob(parts,{type:'application/pdf'});
}
const gray=(w,h)=>'/Width '+w+' /Height '+h+' /ColorSpace /DeviceGray /BitsPerComponent 8 /Interpolate false /Filter /FlateDecode';
export async function compareMrc(raw,w,h,opts={}){
 const draw=i=>'q '+w+' 0 0 '+h+' 0 0 cm /I'+i+' Do Q\n';
 const exact=pdf(w,h,[[await deflate(raw),gray(w,h)]],draw(0));const r=await segmentMrc(raw,w,h,opts);
 if(r.reason)return {exact,selected:'flate',reason:r.reason,metrics:r};
 const candidate=pdf(w,h,[[r.background,gray(r.backgroundWidth,r.backgroundHeight)],[r.foreground,'/Width '+w+' /Height '+h+' /ImageMask true /BitsPerComponent 1 /Decode [1 0] /Interpolate false /Filter /FlateDecode']],draw(0)+(r.ink/255).toFixed(8)+' g\n'+draw(1));
 const {background,foreground,...metrics}=r;return {exact,candidate,selected:candidate.size<exact.size?'mrc':'flate',metrics};
}
