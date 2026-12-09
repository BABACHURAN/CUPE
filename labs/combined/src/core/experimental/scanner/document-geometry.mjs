// Experimental grayscale page detection + banded inverse homography.
// Coordinates are pixel centers, corners ordered TL, TR, BR, BL (clockwise).
const MAX_PIXELS=16*1024*1024;
function raster(data,w,h,c=1){if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||![1,3,4].includes(c)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<2||h<2||w*h>MAX_PIXELS||data.length!==w*h*c)throw RangeError('Invalid raster');}
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area=q=>q.reduce((s,p,i)=>s+p[0]*q[(i+1)%q.length][1]-p[1]*q[(i+1)%q.length][0],0)/2;
function hull(points){points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const half=a=>{const s=[];for(const p of a){while(s.length>=2&&cross(s.at(-2),s.at(-1),p)<=0)s.pop();s.push(p);}s.pop();return s;};return [...half(points),...half(points.slice().reverse())];}
function quad(points){const q=hull(points);while(q.length>4){let k=0,best=Infinity;for(let i=0;i<q.length;i++){const a=Math.abs(cross(q[(i+q.length-1)%q.length],q[i],q[(i+1)%q.length]));if(a<best){best=a;k=i;}}q.splice(k,1);}if(q.length!==4)return null;let first=0;for(let i=1;i<4;i++)if(q[i][0]+q[i][1]<q[first][0]+q[first][1])first=i;return q.slice(first).concat(q.slice(0,first));}
function otsu(hist,n){let total=0;for(let i=0;i<256;i++)total+=i*hist[i];let k=0,s=0,best=-1,t=0;for(let i=0;i<255;i++){k+=hist[i];s+=i*hist[i];if(!k||k===n)continue;const d=s/k-(total-s)/(n-k),v=k*(n-k)*d*d;if(v>best){best=v;t=i;}}return t;}
export async function detectDocument(data,w,h,{maxSide=384,signal,budgetBytes=2*1024*1024}={}){
 raster(data,w,h);if(!Number.isSafeInteger(maxSide)||maxSide<64||maxSide>512||!Number.isSafeInteger(budgetBytes)||budgetBytes<1)throw RangeError('Invalid detection limits');
 const scale=Math.max(1,Math.ceil(Math.max(w,h)/maxSide)),pw=Math.ceil(w/scale),ph=Math.ceil(h/scale),n=pw*ph,trackedBytes=6*n+1024+16*ph;
 if(trackedBytes>budgetBytes)throw RangeError('Detection budget exceeded');
 const preview=new Uint8Array(n),mask=new Uint8Array(n),queue=new Uint32Array(n),hist=new Uint32Array(256);
 const reject=reason=>({status:'manual',reason,corners:null,trackedBytes,preview:[pw,ph]});
 for(let y=0;y<ph;y++){signal?.throwIfAborted();for(let x=0;x<pw;x++){
  // Sparse 2x2 samples per preview cell; bounded work, not full-resolution decode.
  const a=x*scale,b=y*scale,c=Math.min(w-1,a+scale-1),d=Math.min(h-1,b+scale-1),v=Math.round((data[b*w+a]+data[b*w+c]+data[d*w+a]+data[d*w+c])/4);preview[y*pw+x]=v;hist[v]++;
 }if(y%64===63)await new Promise(r=>setTimeout(r,0));}
 const t=otsu(hist,n);
 // Robust separation: Otsu classes must differ materially, even for noisy images.
 let lc=0,ls=0,hc=0,hs=0;for(let i=0;i<256;i++){if(i<=t){lc+=hist[i];ls+=i*hist[i];}else{hc+=hist[i];hs+=i*hist[i];}}
 if(!lc||!hc||hs/hc-ls/lc<24)return reject('low-contrast');
 for(let i=0;i<n;i++)mask[i]=preview[i]>t?1:0;
 let best=0,second=0,bestPoints=null,border=false;
 const left=new Int32Array(ph),right=new Int32Array(ph);
 for(let i=0;i<n;i++){
  if((i&32767)===0){signal?.throwIfAborted();await new Promise(r=>setTimeout(r,0));signal?.throwIfAborted();}if(!mask[i])continue;
  let head=0,tail=1,touches=false;queue[0]=i;mask[i]=0;
  const add=j=>{if(mask[j]){mask[j]=0;queue[tail++]=j;}};
  while(head<tail){const p=queue[head++],x=p%pw,y=(p/pw)|0;if(!x||!y||x===pw-1||y===ph-1)touches=true;
   if(x)add(p-1);if(x+1<pw)add(p+1);if(y)add(p-pw);if(y+1<ph)add(p+pw);if((head&32767)===0){signal?.throwIfAborted();await new Promise(r=>setTimeout(r,0));signal?.throwIfAborted();}}
  if(tail>best){second=best;best=tail;border=touches;left.fill(pw);right.fill(-1);for(let j=0;j<tail;j++){const p=queue[j],x=p%pw,y=(p/pw)|0;left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x);}bestPoints=[];for(let y=0;y<ph;y++)if(right[y]>=0){bestPoints.push([left[y],y]);if(right[y]!==left[y])bestPoints.push([right[y],y]);}}
  else second=Math.max(second,tail);
 }
 if(!bestPoints||best<.12*n||best>.9*n)return reject('page-area');
 if(border)return reject('clipped-or-bright-background');if(second>.55*best)return reject('multiple-candidates');
 const q=quad(bestPoints);if(!q||area(q)<.12*n||best/area(q)<.68||best/area(q)>1.15)return reject('non-quadrilateral');
 // Independent contrast evidence on all four candidate edges.
 const sample=(x,y)=>preview[Math.max(0,Math.min(ph-1,Math.round(y)))*pw+Math.max(0,Math.min(pw-1,Math.round(x)))];
 const support=q.map((a,i)=>{const b=q[(i+1)%4],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(len<8)return 0;let ok=0;for(let j=1;j<=20;j++){const u=j/21,x=a[0]+u*dx,y=a[1]+u*dy,nx=-dy/len*5,ny=dx/len*5;if(sample(x+nx,y+ny)-sample(x-nx,y-ny)>=16)ok++;}return ok/20;});
 if(Math.min(...support)<.6)return reject('weak-edge-support');
 signal?.throwIfAborted();return {status:'candidate',corners:q.map(([x,y])=>[Math.min(w-1,x*scale+(scale-1)/2),Math.min(h-1,y*scale+(scale-1)/2)]),edgeSupport:support,trackedBytes,preview:[pw,ph]};
}
export function planWarp(w,h,corners,{width,height,channels=1,maxChunkBytes=256*1024,budgetBytes=64*1024*1024}={}){
 if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<2||h<2||w*h>MAX_PIXELS||![1,3,4].includes(channels)||!Array.isArray(corners)||corners.length!==4||corners.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[0]>w-1||p[1]<0||p[1]>h-1))throw RangeError('Invalid corners');
 const q=corners;if(area(q)<4||q.some((p,i)=>cross(p,q[(i+1)%4],q[(i+2)%4])<=1e-8))throw RangeError('Degenerate or unordered quad');
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);width??=Math.round(Math.max(dist(q[0],q[1]),dist(q[3],q[2])))+1;height??=Math.round(Math.max(dist(q[0],q[3]),dist(q[1],q[2])))+1;
 if(![width,height,maxChunkBytes,budgetBytes].every(Number.isSafeInteger)||width<2||height<2||width*height>MAX_PIXELS||maxChunkBytes<width*channels||budgetBytes<width*channels)throw RangeError('Warp exceeds limits');
 const rowBytes=width*channels,rowsPerChunk=Math.min(height,Math.floor(Math.min(maxChunkBytes,budgetBytes)/rowBytes));
 return {width,height,channels,rowBytes,rowsPerChunk,outputBytes:rowBytes*height,maxBlockBytes:rowsPerChunk*rowBytes};
}
// Map normalized destination (u,v) to source using a projective homography.
export function homography(q){const [a,b,c,d]=q,dx1=b[0]-c[0],dx2=d[0]-c[0],dx3=a[0]-b[0]+c[0]-d[0],dy1=b[1]-c[1],dy2=d[1]-c[1],dy3=a[1]-b[1]+c[1]-d[1],det=dx1*dy2-dx2*dy1;
 if(Math.abs(det)<1e-12)throw RangeError('Singular homography');const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
 if(Math.min(1,1+g,1+h,1+g+h)<=1e-9)throw RangeError('Unstable homography');
 return [b[0]-a[0]+g*b[0],d[0]-a[0]+h*d[0],a[0],b[1]-a[1]+g*b[1],d[1]-a[1]+h*d[1],a[1],g,h];}
export async function* warpRows(data,w,h,corners,opts={}){
 const p=planWarp(w,h,corners,opts),c=p.channels; raster(data,w,h,c);const [a,b,k,d,e,f,g,j]=homography(corners),signal=opts.signal;
 for(let y0=0;y0<p.height;y0+=p.rowsPerChunk){signal?.throwIfAborted();const rows=Math.min(p.rowsPerChunk,p.height-y0),out=new Uint8Array(rows*p.rowBytes);
  for(let y=0;y<rows;y++){signal?.throwIfAborted();const v=(y+y0)/(p.height-1);for(let x=0;x<p.width;x++){
   const u=x/(p.width-1),z=g*u+j*v+1,sx=Math.max(0,Math.min(w-1,(a*u+b*v+k)/z)),sy=Math.max(0,Math.min(h-1,(d*u+e*v+f)/z)),ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy,ix1=Math.min(w-1,ix+1),iy1=Math.min(h-1,iy+1);
   for(let t=0;t<c;t++){const p00=data[(iy*w+ix)*c+t],p10=data[(iy*w+ix1)*c+t],p01=data[(iy1*w+ix)*c+t],p11=data[(iy1*w+ix1)*c+t];out[(y*p.width+x)*c+t]=Math.round((p00+(p10-p00)*fx)*(1-fy)+(p01+(p11-p01)*fx)*fy);}
  }}signal?.throwIfAborted();yield {y:y0,rows,data:out};if(y0+rows<p.height)await new Promise(r=>setTimeout(r,0));
 }
}
