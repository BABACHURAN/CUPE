// CUPE spatial tone coherence experiment: causal prediction constrained by
// exact 8-neighbor edges and bounded native-channel error. Not a new PDF codec.
import {edgeToneLimits} from './edge-tone.js';
export function spatialTone(raw,w,h,c,{error=2,signal=new AbortController().signal}={}){
 if(!(raw instanceof Uint8Array)||![1,3].includes(c)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>edgeToneLimits.pixels||raw.length!==w*h*c||raw.length>edgeToneLimits.rawBytes||![1,2].includes(error))throw Error('spatial-tone-layout');
 const lock=new Uint8Array(Math.ceil(w*h/8)),dx=[1,-1,0,1],dy=[0,1,1,1];let locked=0;
 const mark=i=>{const b=1<<(i&7);if(!(lock[i>>3]&b)){lock[i>>3]|=b;locked++;}};
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=y*w+x;for(let k=0;k<4;k++){const xx=x+dx[k],yy=y+dy[k];if(xx<0||xx>=w||yy>=h)continue;const j=yy*w+xx;for(let ch=0;ch<c;ch++)if(Math.abs(raw[i*c+ch]-raw[j*c+ch])>=4){mark(i);mark(j);break;}}}}
 const out=new Uint8Array(raw.length);let maxError=0,sse=0,changed=0;
 // Candidate representatives are chosen for spatial run coherence rather than
 // globally rounding all identical tones to one value. Prefer minimal movement on ties.
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=y*w+x,l=Boolean(lock[i>>3]&(1<<(i&7)));for(let k=0;k<c;k++){const j=i*c+k,v=raw[j];let best=v;
  if(!l){let bestScore=Infinity;for(let q=Math.max(0,v-error);q<=Math.min(255,v+error);q++){let score=Math.abs(q-v);if(x){const d=Math.abs(q-out[j-c]);score+=d===0?0:8+d;}if(y){const d=Math.abs(q-out[j-w*c]);score+=d===0?0:8+d;}if(x&&y){const d=Math.abs(q-out[j-(w+1)*c]);score+=d===0?0:2+d;}if(score<bestScore||(score===bestScore&&Math.abs(q-v)<Math.abs(best-v))){bestScore=score;best=q;}}}
  out[j]=best;const e=Math.abs(best-v);maxError=Math.max(maxError,e);sse+=e*e;if(e)changed++;
 }}}
 let gradientChecks=0,maxGradientError=0;
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=y*w+x;for(let k=0;k<4;k++){const xx=x+dx[k],yy=y+dy[k];if(xx<0||xx>=w||yy>=h)continue;const j=yy*w+xx;for(let ch=0;ch<c;ch++){const p=i*c+ch,q=j*c+ch,a=raw[p]-raw[q],b=out[p]-out[q],e=Math.abs(a-b);if((Math.abs(a)>=4&&(out[p]!==raw[p]||out[q]!==raw[q]))||e>2*error)throw Error('spatial-gradient-invariant');maxGradientError=Math.max(maxGradientError,e);gradientChecks++;}}}}
 if(maxError>error)throw Error('spatial-error');
 return {pixels:out,metrics:{error,maxError,lockedPixels:locked,lockedChanged:0,changedSamples:changed,gradientChecks,maxGradientError,psnr:sse?10*Math.log10(255**2*raw.length/sse):null,explicitArrayBytes:raw.byteLength+out.byteLength+lock.byteLength}};
}
