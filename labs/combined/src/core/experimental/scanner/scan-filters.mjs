// R14: bounded, non-binary document enhancement. No hidden resize or mode fallback.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const luma=(r,g,b)=>(77*r+150*g+29*b+128)>>8;
export function planFilter(w,h,c,mode,{tile=64,maxChunkBytes=262144,budgetBytes=4*1048576}={}){
 if(![w,h,tile,maxChunkBytes,budgetBytes].every(Number.isSafeInteger)||w<1||h<1||w*h>16*1048576||![1,3,4].includes(c)||!['original','magic-color','grayscale','fine-text'].includes(mode)||tile<16||tile>256)throw RangeError('Invalid filter settings');
 if(mode==='magic-color'&&c===1)throw RangeError('Color input required');
 const channels=mode==='original'||mode==='magic-color'?c:1,cols=Math.ceil(w/tile),rows=Math.ceil(h/tile),fieldBytes=mode==='original'?0:4*cols*rows+1024,rowBytes=w*channels;
 const rowsPerChunk=Math.min(h,Math.floor(Math.min(maxChunkBytes,budgetBytes-fieldBytes)/rowBytes));if(rowsPerChunk<1)throw RangeError('Filter budget exceeded');
 return {w,h,c,mode,tile,cols,rows,channels,rowBytes,rowsPerChunk,fieldBytes,maxBlockBytes:rowsPerChunk*rowBytes,trackedBytes:fieldBytes+rowsPerChunk*rowBytes};
}
export async function* filterRows(data,w,h,c,mode,opts={}){
 const p=planFilter(w,h,c,mode,opts),signal=opts.signal;if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==w*h*c)throw RangeError('Invalid filter input');
 const gray=i=>c===1?data[i]:luma(data[i*c],data[i*c+1],data[i*c+2]);
 let field;if(mode!=='original'){
  field=new Float32Array(p.cols*p.rows);const hist=new Uint32Array(256);
  for(let ty=0;ty<p.rows;ty++){signal?.throwIfAborted();for(let tx=0;tx<p.cols;tx++){
   hist.fill(0);let count=0;for(let y=ty*p.tile;y<Math.min(h,(ty+1)*p.tile);y+=2)for(let x=tx*p.tile;x<Math.min(w,(tx+1)*p.tile);x+=2){hist[gray(y*w+x)]++;count++;}
   let v=0,n=0;while(v<255&&(n+=hist[v])<count*.9)v++;field[ty*p.cols+tx]=Math.max(64,v);
  }if(ty%8===7)await new Promise(r=>setTimeout(r,0));}
 }
 const bg=(x,y)=>{const a=clamp(x/p.tile-.5,0,p.cols-1),b=clamp(y/p.tile-.5,0,p.rows-1),i=Math.floor(a),j=Math.floor(b),ii=Math.min(i+1,p.cols-1),jj=Math.min(j+1,p.rows-1),u=a-i,v=b-j;return (field[j*p.cols+i]*(1-u)+field[j*p.cols+ii]*u)*(1-v)+(field[jj*p.cols+i]*(1-u)+field[jj*p.cols+ii]*u)*v;};
 for(let y0=0;y0<h;y0+=p.rowsPerChunk){signal?.throwIfAborted();const rows=Math.min(p.rowsPerChunk,h-y0),out=new Uint8Array(rows*p.rowBytes);
  for(let j=0;j<rows;j++){signal?.throwIfAborted();for(let x=0;x<w;x++){const i=(y0+j)*w+x,k=(j*w+x)*p.channels;
   if(mode==='original'){for(let t=0;t<c;t++)out[k+t]=data[i*c+t];continue;}
   const v=gray(i),gain=clamp(240/bg(x,y0+j),.85,2),norm=clamp(v*gain,0,255);
   if(mode==='magic-color'){for(let t=0;t<3;t++)out[k+t]=Math.round(clamp(data[i*c+t]*gain,0,255));if(c===4)out[k+3]=data[i*c+3];}
   else out[k]=Math.round(clamp(mode==='fine-text'?240-(240-norm)*1.35:norm,0,255));
  }}signal?.throwIfAborted();yield {y:y0,rows,data:out};if(y0+rows<h)await new Promise(r=>setTimeout(r,0));
 }
}
