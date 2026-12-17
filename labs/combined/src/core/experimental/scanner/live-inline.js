// Live camera boundary inside the scanner lab. Capture feeds the normal
// scanner pipeline through the file input, so crop/filters/output are shared.
import {detectLines} from './smart-crop.js';
const $=id=>document.getElementById(id);
let stream=null,timer=null,seen=0,last=null,busy=false,cooling=false;
const work=document.createElement('canvas');
const setState=(t,ok=false)=>{const el=$('liveState');el.textContent=t;el.style.color=ok?'var(--accent)':''};
function draw(corners,vw,vh){
 const c=$('liveOverlay'),r=$('livePreview').getBoundingClientRect();
 c.width=r.width*devicePixelRatio;c.height=r.height*devicePixelRatio;
 const x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);
 if(!corners)return;
 x.strokeStyle='#9edfc5';x.lineWidth=3*devicePixelRatio;x.beginPath();
 corners.forEach(([px,py],i)=>{const X=px/vw*c.width,Y=py/vh*c.height;i?x.lineTo(X,Y):x.moveTo(X,Y)});
 x.closePath();x.stroke();x.fillStyle='#9edfc5';
 for(const [px,py] of corners){x.beginPath();x.arc(px/vw*c.width,py/vh*c.height,6*devicePixelRatio,0,7);x.fill()}
}
function capture(){
 const v=$('liveCam');if(!stream||cooling)return;cooling=true;
 const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
 c.getContext('2d').drawImage(v,0,0);
 c.toBlob(b=>{
  if(!b){cooling=false;return}
  const f=new File([b],'cupe-live-scan.jpg',{type:'image/jpeg'});
  const dt=new DataTransfer();dt.items.add(f);
  const input=$('file');input.files=dt.files;
  input.dispatchEvent(new Event('change'));
  setState('Captured — check the crop below and scan.',true);
  stop();
 },'image/jpeg',0.95);
}
function tick(){
 const v=$('liveCam');if(!stream||busy||cooling||v.readyState<2)return;busy=true;
 try{
  const scale=Math.min(1,400/Math.max(v.videoWidth,v.videoHeight));
  work.width=Math.round(v.videoWidth*scale);work.height=Math.round(v.videoHeight*scale);
  const ctx=work.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(v,0,0,work.width,work.height);
  const pv=$('livePreview');if(pv.width!==work.width){pv.width=work.width;pv.height=work.height}
  pv.getContext('2d').drawImage(work,0,0);
  const img=ctx.getImageData(0,0,work.width,work.height);
  let lum=0;for(let i=0;i<img.data.length;i+=400)lum+=img.data[i]+img.data[i+1]+img.data[i+2];
  const avgLum=lum/(img.data.length/400)/3;
  if(avgLum<8){draw(null);seen=0;last=null;setState('Camera frame is black — check the webcam cover, light, or another app using the camera.');busy=false;return}
  const t0=performance.now();
  const res=detectLines(img.data,work.width,work.height,{mode:document.getElementById('cropMode')?.value||'auto',maxSide:400});
  const ms=Math.round(performance.now()-t0);
  if(res.status==='candidate'){
   draw(res.corners,work.width,work.height);
   const moved=last?Math.max(...res.corners.map((p,i)=>Math.hypot(p[0]-last[i][0],p[1]-last[i][1]))):0;
   seen=moved<48?seen+1:1;last=res.corners;
   setState('Boundary found · '+seen+'/3 · detection '+ms+' ms'+(seen>=3?' · capturing…':' · hold the phone steady'),true);
   if($('liveAuto').checked&&seen>=3)capture();
  }else{draw(null);seen=0;last=null;setState('Looking for the boundary… place the page on a dark background, fully in frame. ('+ms+' ms)')}
 }catch(e){setState('Detection error: '+e.message)}
 busy=false;
}
function stop(){
 clearInterval(timer);timer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;
 $('liveCam').srcObject=null;draw(null);seen=0;last=null;cooling=false;
 $('liveStart').disabled=false;$('liveCapture').disabled=true;$('liveStop').disabled=true;
 $('liveWrap').hidden=true;
}
$('liveCapture').onclick=capture;
$('liveStop').onclick=()=>{stop();setState('Camera is off.')};
$('liveStart').onclick=async()=>{
 try{
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:2560},height:{ideal:1920}},audio:false});
  $('liveWrap').hidden=false;const v=$('liveCam');v.srcObject=stream;await v.play().catch(()=>{});await new Promise(r=>{if(v.readyState>=2)r();else v.onloadedmetadata=()=>r()});
  $('liveStart').disabled=true;$('liveCapture').disabled=false;$('liveStop').disabled=false;
  setState('Camera running ('+v.videoWidth+'x'+v.videoHeight+')… bring the page into frame.');
  timer=setInterval(tick,250);
 }catch(e){setState('Camera failed to open: '+e.message+' — check permission.')}
};
