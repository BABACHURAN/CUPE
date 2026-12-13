// CUPE experimental hybrid line detector. No ML models or external dependencies.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
const area=q=>q.reduce((a,p,i)=>a+p[0]*q[(i+1)%4][1]-p[1]*q[(i+1)%4][0],0)/2;
const length=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function detectLines(rgba,w,h,{mode='auto',maxSide=400}={}){
 if(!['auto','right','left'].includes(mode)||!Number.isInteger(w)||!Number.isInteger(h)||w<16||h<16||w*h>16*1048576||rgba.length!==w*h*4||!Number.isInteger(maxSide)||maxSide<160||maxSide>512)throw Error('Invalid crop input');
 const s=Math.min(1,maxSide/Math.max(w,h)),W=Math.round(w*s),H=Math.round(h*s),n=W*H,g=new Float32Array(n),sm=new Float32Array(n),tmp=new Float32Array(n);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){let sum=0,c=0;const x0=Math.floor(x*w/W),x1=Math.max(x0+1,Math.floor((x+1)*w/W)),y0=Math.floor(y*h/H),y1=Math.max(y0+1,Math.floor((y+1)*h/H));for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++){const i=(yy*w+xx)*4;sum+=(77*rgba[i]+150*rgba[i+1]+29*rgba[i+2])/256;c++;}g[y*W+x]=sum/c;}
 // Illumination normalisation: divide by a large-kernel blurred copy so slow
 // shading ramps (page curl, spine shadow, uneven light) stop voting as page
 // edges. Sharp page boundaries survive because they are local. Diagnosis and
 // synthetic/real-photo evidence: SMART-CROP-REPORT.md.
 {const r=clamp(Math.round(Math.min(W,H)/30),6,16),bg=new Float32Array(n);
  for(let y=0;y<H;y++){let s=0;for(let x=-r;x<=r;x++)s+=g[y*W+clamp(x,0,W-1)];for(let x=0;x<W;x++){tmp[y*W+x]=s/(2*r+1);s+=g[y*W+clamp(x+r+1,0,W-1)]-g[y*W+clamp(x-r,0,W-1)];}}
  for(let x=0;x<W;x++){let s=0;for(let y=-r;y<=r;y++)s+=tmp[clamp(y,0,H-1)*W+x];for(let y=0;y<H;y++){bg[y*W+x]=s/(2*r+1);s+=tmp[clamp(y+r+1,0,H-1)*W+x]-tmp[clamp(y-r,0,H-1)*W+x];}}
  for(let i=0;i<n;i++)g[i]=clamp(g[i]/(bg[i]+1)*180,0,255);}
 for(let y=0;y<H;y++)for(let x=0;x<W;x++)tmp[y*W+x]=(g[y*W+Math.max(0,x-1)]+2*g[y*W+x]+g[y*W+Math.min(W-1,x+1)])/4;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++)sm[y*W+x]=(tmp[Math.max(0,y-1)*W+x]+2*tmp[y*W+x]+tmp[Math.min(H-1,y+1)*W+x])/4;
 const at=(x,y)=>sm[clamp(Math.round(y),0,H-1)*W+clamp(Math.round(x),0,W-1)];
 // Gradient-oriented line voting; slope search ±0.8 (about ±39 degrees).
 function lines(vertical){const A=vertical?H:W,B=vertical?W:H,offset=Math.ceil(A*.45),N=B+2*offset+2,slopes=Array.from({length:41},(_,i)=>(i-20)*.04),acc=slopes.map(()=>new Float32Array(N));
  const val=(u,v)=>vertical?at(v,u):at(u,v);
  for(let u=3;u<A-3;u++)for(let v=3;v<B-3;v++){const dv=val(u,v+2)-val(u,v-2),du=val(u+2,v)-val(u-2,v);if(Math.abs(dv)<6||Math.abs(du)>Math.abs(dv)*1.05)continue;const slope=-du/dv,k=Math.round(slope/.04)+20;for(let j=Math.max(0,k-3);j<=Math.min(40,k+3);j++){const b=Math.round(v-slopes[j]*(u-(A-1)/2))+offset;if(b>=0&&b<N)acc[j][b]+=Math.min(65,Math.abs(dv))*(1-.10*Math.abs(j-k));}}
  let candidates=[];for(let j=0;j<41;j++)for(let b=1;b<N-1;b++){const score=acc[j][b]+.5*(acc[j][b-1]+acc[j][b+1]);if(score>100)candidates.push({m:slopes[j],b:b-offset,score});}
  candidates.sort((a,b)=>b.score-a.score);const chosen=[];for(const l of candidates){if(l.b<-.15*B||l.b>1.15*B||chosen.some(k=>Math.abs(k.b-l.b)<5&&Math.abs(k.m-l.m)<.11)||chosen.filter(k=>Math.floor(k.b/(B/10))===Math.floor(l.b/(B/10))).length>=3)continue;chosen.push(l);if(chosen.length===28)break;}return chosen.sort((a,b)=>a.b-b.b);
 }
 const vs=lines(true),hs=lines(false);const intersection=(v,t)=>{const b=v.b-v.m*(H-1)/2,d=t.b-t.m*(W-1)/2,z=1-v.m*t.m;if(Math.abs(z)<.2)return [-999,-999];const x=(b+v.m*d)/z;return [x,t.m*x+d];};
 // Check directed paper-to-background transitions across each side. For an explicit
 // book-page mode, the gutter may be a narrow dark ridge instead of a step.
 function edge(a,b,seam){const len=length(a,b),dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len,nx=-dy,ny=dx;let step=0,hit=0,ridge=0,inside=0,count=0;
  for(let i=1;i<=20;i++){const x=a[0]+(b[0]-a[0])*i/21,y=a[1]+(b[1]-a[1])*i/21;if(x<0||x>=W||y<0||y>=H)continue;const inV=(at(x+nx*4,y+ny*4)+at(x+nx*7,y+ny*7))/2,out=(at(x-nx*4,y-ny*4)+at(x-nx*7,y-ny*7))/2;const d=inV-out;let mid=255;for(let j=-2;j<=2;j++)mid=Math.min(mid,at(x+nx*j,y+ny*j));const valley=Math.min(inV,out)-mid;step+=clamp(d,-30,65);hit+=d>10?1:0;ridge+=valley>8?1:0;inside+=inV;count++;}
  if(count<12)return {value:-1,hit:0,step:0};const mean=step/count,frac=hit/count,r=ridge/count;return {value:seam?Math.max(mean/50+frac*.55,r*.85+Math.max(0,mean)/90):mean/50+frac*.55,hit:frac,step:mean,ridge:r,inside:inside/count};
 }
 let best=null,second=null;const diag={considered:0,rejectedGeometry:0,rejectedEdge:0,bestRejected:null};const consider=(q)=>{diag.considered++;const ar=area(q),ratio=ar/n;if(ratio<.16||ratio>.94||q.some(p=>p[0]<-3||p[0]>W+2||p[1]<-3||p[1]>H+2)||q.some((p,i)=>cross(p,q[(i+1)%4],q[(i+2)%4])<1)){diag.rejectedGeometry++;return;}const lens=q.map((p,i)=>length(p,q[(i+1)%4]));if(Math.min(...lens)<Math.min(W,H)*.19||lens[0]/lens[2]>2.2||lens[2]/lens[0]>2.2||lens[1]/lens[3]>2.2||lens[3]/lens[1]>2.2){diag.rejectedGeometry++;return;}const center=q.reduce((x,p)=>x+p[0]/4,0)/W;if(mode==='right'&&center<.53||mode==='left'&&center>.47){diag.rejectedGeometry++;return;}const e=q.map((p,i)=>edge(p,q[(i+1)%4],mode==='right'&&i===3||mode==='left'&&i===1));const seam=mode==='right'?3:mode==='left'?1:-1;for(let i=0;i<4;i++){if(i===seam){if(e[i].value<.17){diag.rejectedEdge++;const s=e.reduce((a,v)=>a+v.value,0);if(!diag.bestRejected||s>diag.bestRejected.score)diag.bestRejected={score:s,failedEdge:i,seam:true,edgeHit:e.map(v=>v.hit),edgeStep:e.map(v=>Math.round(v.step)),areaFraction:ratio};return;}}else if(e[i].hit<.35||e[i].step<7){diag.rejectedEdge++;const s=e.reduce((a,v)=>a+v.value,0);if(!diag.bestRejected||s>diag.bestRejected.score)diag.bestRejected={score:s,failedEdge:i,seam:false,edgeHit:e.map(v=>v.hit),edgeStep:e.map(v=>Math.round(v.step)),areaFraction:ratio};return;}}
 const score=e.reduce((a,v)=>a+v.value,0)+1.5*ratio+Math.min(...e.map(v=>v.value))*.55;if(!best||score>best.score){second=best;best={q,score,e,ratio};}else if(!second||score>second.score)second={q,score,e,ratio};};
 for(let i=0;i<vs.length;i++)for(let j=i+1;j<vs.length;j++){if(vs[j].b-vs[i].b<W*.23)continue;for(let a=0;a<hs.length;a++)for(let b=a+1;b<hs.length;b++){if(hs[b].b-hs[a].b<H*.23)continue;consider([intersection(vs[i],hs[a]),intersection(vs[j],hs[a]),intersection(vs[j],hs[b]),intersection(vs[i],hs[b])]);}}
 if(!best)return {status:'manual',corners:null,reason:'no-supported-quadrilateral',method:'gradient-lines-v2',lineCounts:[vs.length,hs.length],diagnostics:diag};
 return {status:'candidate',corners:best.q.map(([x,y])=>[clamp(x*(w-1)/(W-1),0,w-1),clamp(y*(h-1)/(H-1),0,h-1)]),method:'gradient-lines-v2',mode,score:best.score,edgeSupport:best.e.map(e=>e.hit),edgeContrast:best.e.map(e=>e.step),areaFraction:best.ratio,lineCounts:[vs.length,hs.length],diagnostics:diag};
}
