// Conservative native-sample resize experiment, only for proved full-page
// axis-aligned placements. A smaller image is never selected solely by DPI.
// Require BOTH nearest and bilinear reconstruction bounds; all endpoints of
// >=4-level original gradients must remain exact under both reconstructions.
export function resizeCandidate(raw,w,h,c,mediaW,mediaH,{minDpi=200,maxError=2,signal=new AbortController().signal}={}){
 if(!(raw instanceof Uint8Array)||![1,3].includes(c)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<2||h<2||raw.length!==w*h*c||raw.length>8*1048576||!Number.isFinite(mediaW)||!Number.isFinite(mediaH)||mediaW<=0||mediaH<=0||w%2||h%2)return {reason:'resize-layout'};
 const nw=w/2,nh=h/2,dpi=Math.min(w*72/mediaW,h*72/mediaH),targetDpi=dpi/2;
 if(targetDpi<minDpi)return {reason:'dpi-floor',dpi,targetDpi};
 const out=new Uint8Array(nw*nh*c);
 for(let y=0;y<nh;y++){signal.throwIfAborted();for(let x=0;x<nw;x++)for(let k=0;k<c;k++){const i=(2*y*w+2*x)*c+k;out[(y*nw+x)*c+k]=Math.round((raw[i]+raw[i+c]+raw[i+w*c]+raw[i+(w+1)*c])/4);}}
 let max=0,sse=0,locked=0,checked=0;const at=(x,y,k)=>out[(Math.min(nh-1,Math.max(0,y))*nw+Math.min(nw-1,Math.max(0,x)))*c+k];
 for(let y=0;y<h;y++){signal.throwIfAborted();for(let x=0;x<w;x++){const i=(y*w+x)*c,fx=x/2-.25,fy=y/2-.25,ix=Math.floor(fx),iy=Math.floor(fy),a=fx-ix,b=fy-iy;for(let k=0;k<c;k++){const v=raw[i+k],near=at(x>>1,y>>1,k),linear=Math.round((1-b)*((1-a)*at(ix,iy,k)+a*at(ix+1,iy,k))+b*((1-a)*at(ix,iy+1,k)+a*at(ix+1,iy+1,k)));const e=Math.max(Math.abs(v-near),Math.abs(v-linear));if(e>maxError)return {reason:'reconstruction-error',dpi,targetDpi,maxError:e};max=Math.max(max,e);sse+=(v-linear)**2;checked++;let edge=false;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(x+dx>=0&&x+dx<w&&y+dy>=0&&y+dy<h&&Math.abs(v-raw[((y+dy)*w+x+dx)*c+k])>=4)edge=true;if(edge){locked++;if(e)return {reason:'resize-edge-lock',dpi,targetDpi};}}}}
 return {pixels:out,width:nw,height:nh,metrics:{dpi,targetDpi,maxError:max,lockedSamples:locked,checked,psnr:sse?10*Math.log10(255**2*raw.length/sse):null,explicitArrayBytes:raw.byteLength+out.byteLength}};
}
