// User-owned Toolbox source, benchmark-only snapshot.
// Source: BABACHURAN/chirags-toolbox assets/tool-scanner.js blob d656ef1cdbc04b0f28421cc0fef1ff8c51024596
// adaptiveBW extracted verbatim; no parameter or arithmetic changes.
function adaptiveBW(idata,w,h){
  const d=idata.data;const gray=new Float32Array(w*h);
  for(let i=0,p=0;i<d.length;i+=4,p++)gray[p]=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
  const W=w+1;
  const integ=new Float64Array(W*(h+1)),integSq=new Float64Array(W*(h+1));
  for(let y=0;y<h;y++){let row=0,rowSq=0;for(let x=0;x<w;x++){const g=gray[y*w+x];row+=g;rowSq+=g*g;integ[(y+1)*W+x+1]=integ[y*W+x+1]+row;integSq[(y+1)*W+x+1]=integSq[y*W+x+1]+rowSq}}
  const rad=Math.max(16,Math.min(90,Math.round(Math.min(w,h)/22)));
  const K=0.18,R=128; /* K tuned on synthetic pages: 0.22 erased faint pencil/stamp strokes, 0.18 keeps them and still whites out soft shadow blobs */
  for(let y=0;y<h;y++){
    const y0=Math.max(0,y-rad),y1=Math.min(h-1,y+rad);
    for(let x=0;x<w;x++){
      const x0=Math.max(0,x-rad),x1=Math.min(w-1,x+rad);
      const cnt=(x1-x0+1)*(y1-y0+1);
      const sum=integ[(y1+1)*W+x1+1]-integ[y0*W+x1+1]-integ[(y1+1)*W+x0]+integ[y0*W+x0];
      const sumSq=integSq[(y1+1)*W+x1+1]-integSq[y0*W+x1+1]-integSq[(y1+1)*W+x0]+integSq[y0*W+x0];
      const mean=sum/cnt;
      let variance=sumSq/cnt-mean*mean;if(variance<0)variance=0;
      const std=Math.sqrt(variance);
      let thr=mean*(1+K*((std/R)-1));
      if(std<4)thr=mean-10; /* flat paper area: keep it white */
      const v=gray[y*w+x]>thr?255:0;
      const i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=v;
    }
  }
}

export const TOOLBOX_SOURCE_BLOB="d656ef1cdbc04b0f28421cc0fef1ff8c51024596";
export function toolboxBW(input,w,h){
 if(!(input instanceof Uint8Array)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||input.length!==w*h||input.length>16777216)throw RangeError("Invalid Toolbox fixture");
 const t=performance.now(),rgba=new Uint8ClampedArray(input.length*4);
 for(let i=0,j=0;i<input.length;i++,j+=4){rgba[j]=rgba[j+1]=rgba[j+2]=input[i];rgba[j+3]=255;}
 const start=performance.now();
 adaptiveBW({data:rgba},w,h);
 const kernelMs=performance.now()-start;
 const output=new Uint8Array(input.length);
 for(let i=0,j=0;i<output.length;i++,j+=4)output[i]=rgba[j];
 return {output,kernelMs,adapterBeforeReturnMs:performance.now()-t,estimatedArrayBytes:5*input.length+4*input.length+16*(w+1)*(h+1),radius:Math.max(16,Math.min(90,Math.round(Math.min(w,h)/22))),k:.18,R:128,flatPaperCorrection:true};
}
