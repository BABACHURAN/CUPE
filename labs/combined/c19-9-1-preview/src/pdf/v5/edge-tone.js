// CUPE experimental Edge-Locked Tone Coalescing (ELTC).
// PDF-compatible 8-bit output; not a new entropy codec. No claim of literature novelty.
// A histogram of *unlocked* tones is covered by bounded intervals; locked samples remain exact.
// Two-dimensional 8-neighbor protection. No downsampling or global binarization.
const MiB=1048576;
export const edgeToneLimits=Object.freeze({rawBytes:8*MiB,pixels:4*1024*1024});
export function toneMap(hist,error){
 if(hist.length!==256||![0,1,2,3,4].includes(error))throw Error('tone-map-options');
 const map=Uint8Array.from({length:256},(_,i)=>i);
 // Cover present tones greedily with max width 2*error; choose weighted median
 // constrained to the intersection of all per-tone error intervals.
 for(let a=0;a<256;){if(!hist[a]){a++;continue;}let b=a;for(let i=a+1;i<=Math.min(255,a+2*error);i++)if(hist[i])b=i;
  let total=0;for(let i=a;i<=b;i++)total+=hist[i];let median=a,seen=0;for(let i=a;i<=b;i++){seen+=hist[i];if(seen*2>=total){median=i;break;}}
  const q=Math.min(a+error,Math.max(b-error,median));for(let i=a;i<=b;i++)map[i]=q;a=b+1;
 }return map;
}
function edge(a,w,h,c,x,y,threshold){
 const i=(y*w+x)*c;
 for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
  if(!(dx||dy)||x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;
  const j=((y+dy)*w+x+dx)*c;for(let k=0;k<c;k++)if(Math.abs(a[i+k]-a[j+k])>=threshold)return true;
 }return false;
}
export function coalesceTones(raw,w,h,c,{error=2,threshold=4,signal=new AbortController().signal}={}){
 if(!(raw instanceof Uint8Array)||![1,3].includes(c)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>edgeToneLimits.pixels||raw.length!==w*h*c||raw.length>edgeToneLimits.rawBytes||![1,2,3,4].includes(error)||threshold!==4)throw Error('edge-tone-layout');
 const locked=new Uint8Array(Math.ceil(w*h/8)),hist=Array.from({length:c},()=>new Uint32Array(256));let lockedPixels=0;
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=y*w+x;if(edge(raw,w,h,c,x,y,threshold)){locked[i>>3]|=1<<(i&7);lockedPixels++;}else for(let k=0;k<c;k++)hist[k][raw[i*c+k]]++;}}
 const maps=hist.map(v=>toneMap(v,error)),out=new Uint8Array(raw.length);let maxError=0,sse=0,changed=0,lockedChanged=0,maxGradientError=0,gradientChecks=0;const dxs=[1,-1,0,1],dys=[0,1,1,1];
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=y*w+x,lock=Boolean(locked[i>>3]&(1<<(i&7)));for(let k=0;k<c;k++){const p=i*c+k,v=raw[p],u=lock?v:maps[k][v],e=Math.abs(u-v);out[p]=u;maxError=Math.max(maxError,e);sse+=e*e;if(e){changed++;if(lock)lockedChanged++;}}}}
 // Independent reconstruction audit across every channel and 4 forward neighbor directions.
 // If original gradient >=4, preserve both endpoints exactly; otherwise bound gradient error.
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=(y*w+x)*c;for(let dir=0;dir<4;dir++){const dx=dxs[dir],dy=dys[dir];if(x+dx<0||x+dx>=w||y+dy>=h)continue;const j=((y+dy)*w+x+dx)*c;for(let k=0;k<c;k++){const a=raw[i+k]-raw[j+k],b=out[i+k]-out[j+k],e=Math.abs(a-b);maxGradientError=Math.max(maxGradientError,e);gradientChecks++;if(Math.abs(a)>=threshold&&(raw[i+k]!==out[i+k]||raw[j+k]!==out[j+k]))throw Error('edge-lock-invariant');if(e>2*error)throw Error('gradient-error-invariant');}}}}
 if(maxError>error||lockedChanged)throw Error('tone-quality-invariant');
 const psnr=sse?10*Math.log10(255**2*raw.length/sse):null;
 return {pixels:out,metrics:{maxError,psnr,lockedPixels,lockedChanged,changedSamples:changed,gradientChecks,maxGradientError,explicitArrayBytes:raw.byteLength+out.byteLength+locked.byteLength+c*(1024+256),error,threshold}};
}
export async function deflateVerified(a,signal=new AbortController().signal){
 const blob=await new Response(new Blob([a]).stream().pipeThrough(new CompressionStream('deflate'))).blob();
 const reader=blob.stream().pipeThrough(new DecompressionStream('deflate')).getReader();let offset=0;
 try{for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;if(offset+value.length>a.length)throw Error('inflate-length');for(let i=0;i<value.length;i++)if(value[i]!==a[offset+i])throw Error('inflate-mismatch');offset+=value.length;}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(offset!==a.length)throw Error('inflate-length');return blob;
}
