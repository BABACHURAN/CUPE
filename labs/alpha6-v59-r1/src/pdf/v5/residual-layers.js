// CUPE Edge-Locked Residual Layering (ERL), grayscale feasibility engine.
// Standard PDF background image + full-resolution foreground + 8-bit soft mask.
// A block's background maximizes admissible coverage; every exception is exact.
// The mechanism is a research implementation of known layering/exception coding concepts.
import {deflateVerified,edgeToneLimits} from './edge-tone.js';
const M=1048576;
export async function residualLayers(raw,w,h,{error=2,block=4,fusedOnly=false,signal=new AbortController().signal}={}){
 if(!(raw instanceof Uint8Array)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<2||h<2||w*h!==raw.length||raw.length>edgeToneLimits.pixels||![2,4,8].includes(block)||w%block||h%block||![0,1,2].includes(error))return {reason:'layout-budget-or-alignment'};
 const locked=new Uint8Array(Math.ceil(w*h/8));let lockedPixels=0;
 // Lock both endpoints of every 8-neighbor contrast >=4, including diagonal strokes.
 const dx=[1,-1,0,1],dy=[0,1,1,1];
 const mark=i=>{const mask=1<<(i&7);if(!(locked[i>>3]&mask)){locked[i>>3]|=mask;lockedPixels++;}};
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=y*w+x;for(let k=0;k<4;k++){const xx=x+dx[k],yy=y+dy[k];if(xx>=0&&xx<w&&yy<h){const j=yy*w+xx;if(Math.abs(raw[i]-raw[j])>=4){mark(i);mark(j);}}}}}
 const bw=w/block,bh=h/block,bg=new Uint8Array(bw*bh),fg=new Uint8Array(raw.length),alpha=new Uint8Array(raw.length);
 const lockHist=new Uint16Array(256),freeHist=new Uint16Array(256);let masked=0,sse=0,maxError=0,maxGradientError=0,changed=0;
 for(let y=0;y<h;y+=block){signal.throwIfAborted();for(let x=0;x<w;x+=block){
  let min=255,max=0;
  for(let r=0;r<block;r++)for(let c=0;c<block;c++){const i=(y+r)*w+x+c,v=raw[i];min=Math.min(min,v);max=Math.max(max,v);(locked[i>>3]&(1<<(i&7))?lockHist:freeHist)[v]++;}
  // Sliding histogram window: free tones may vary by <=e; locked tones must be exact.
  let score=-1,choice=max,window=0;for(let v=Math.max(0,min-error);v<=Math.min(255,min+error);v++)window+=freeHist[v];
  for(let v=min;v<=max;v++){const n=lockHist[v]+window;if(n>=score){score=n;choice=v;}if(v-error>=0)window-=freeHist[v-error];if(v+error+1<256)window+=freeHist[v+error+1];}
  bg[y/block*bw+x/block]=choice;
  for(let r=0;r<block;r++)for(let c=0;c<block;c++){const i=(y+r)*w+x+c,v=raw[i],d=Math.abs(v-choice),l=locked[i>>3]&(1<<(i&7));if((l&&d)||d>error){alpha[i]=255;fg[i]=v;masked++;}else{maxError=Math.max(maxError,d);sse+=d*d;if(d)changed++;}}
  lockHist.fill(0,min,max+1);freeHist.fill(0,min,max+1);
 }}
 if(masked/raw.length>.65)return {reason:'residual-density',maskFraction:masked/raw.length,lockedPixels};
 // Native reconstruction audit independent of the block selection score.
 const at=(x,y)=>{const i=y*w+x;return alpha[i]?fg[i]:bg[Math.floor(y/block)*bw+Math.floor(x/block)];};
 let checked=0;
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=y*w+x,v=at(x,y);if(Math.abs(raw[i]-v)>error||((locked[i>>3]&(1<<(i&7)))&&raw[i]!==v))throw Error('erl-sample-invariant');for(let k=0;k<4;k++){const xx=x+dx[k],yy=y+dy[k];if(xx<0||xx>=w||yy>=h)continue;const j=yy*w+xx,a=raw[i]-raw[j],b=v-at(xx,yy);if(Math.abs(a)>=4&&a!==b)throw Error('erl-edge-invariant');const e=Math.abs(a-b);if(e>2*error)throw Error('erl-gradient-bound');maxGradientError=Math.max(maxGradientError,e);checked++;}}}
 // Fused output avoids independent resampling of multiple PDF layers.
 if(fusedOnly){for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++)fg[y*w+x]=at(x,y);}return {pixels:fg,metrics:{block,error,lockedPixels,lockedChanged:0,changedSamples:changed,maxError,maxGradientError,gradientChecks:checked,maskFraction:masked/raw.length,psnr:sse?10*Math.log10(255**2*raw.length/sse):null,exact:maxError===0,explicitArrayBytes:raw.byteLength+locked.byteLength+bg.byteLength+fg.byteLength+alpha.byteLength+lockHist.byteLength+freeHist.byteLength}};}
 const b=await deflateVerified(bg,signal),f=await deflateVerified(fg,signal),a=await deflateVerified(alpha,signal);
 const psnr=sse?10*Math.log10(255**2*raw.length/sse):null;
 return {background:b,foreground:f,alpha:a,width:w,height:h,backgroundWidth:bw,backgroundHeight:bh,metrics:{block,error,lockedPixels,lockedChanged:0,changedSamples:changed,maxError,maxGradientError,gradientChecks:checked,maskFraction:masked/raw.length,psnr,exact:maxError===0,explicitArrayBytes:raw.byteLength+locked.byteLength+bg.byteLength+fg.byteLength+alpha.byteLength+lockHist.byteLength+freeHist.byteLength,backgroundBytes:b.size,foregroundBytes:f.size,alphaBytes:a.size}};
}
const b64=a=>{let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s);};
const encoded=async blob=>b64(new Uint8Array(await blob.arrayBuffer()));
// Build a standard PDF Form replacing the original named image XObject. No change to
// page content operators; callers MUST prove all original refs are XObject resources.
export async function makeResidualPatch(spec,layer,nextObject){
 if(layer.reason||!Number.isSafeInteger(nextObject)||nextObject<1||nextObject>100000)throw Error('erl-patch-id');
 const {width:w,height:h,backgroundWidth:bw,backgroundHeight:bh}=layer;
 if(w!==spec.w||h!==spec.h||spec.c!==1||spec.dict['/Interpolate']===true)throw Error('erl-patch-layout');
 const bg=nextObject+' 0 R',fg=(nextObject+1)+' 0 R',mask=(nextObject+2)+' 0 R';
 const dict=(w,h)=>({'/Type':'/XObject','/Subtype':'/Image','/Width':w,'/Height':h,'/ColorSpace':'/DeviceGray','/BitsPerComponent':8,'/Interpolate':false,'/Filter':'/FlateDecode'});
 const stream=(dict,data)=>({stream:{dict,data}});
 const form={'/Type':'/XObject','/Subtype':'/Form','/FormType':1,'/BBox':[0,0,1,1],'/Resources':{'/XObject':{'/BG':bg,'/FG':fg}}};
 return {[spec.id]:stream(form,btoa('q /BG Do Q\nq /FG Do Q\n')),['obj:'+bg]:stream(dict(bw,bh),await encoded(layer.background)),['obj:'+fg]:stream({...dict(w,h),'/SMask':mask},await encoded(layer.foreground)),['obj:'+mask]:stream(dict(w,h),await encoded(layer.alpha))};
}
