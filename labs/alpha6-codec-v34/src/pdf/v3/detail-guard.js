// Conservative native-grid thin dark-line proxy; no fixture coordinates.
// 5-pixel coherence filters isolated noise, not a general handwriting detector.
export function checkFaintBand(src,rgba,w,h,start=0,rows=h){
 if(src.length!==w*h||rgba.length!==w*h*4)throw Error('detail-layout');
 let checked=0,failed=0;
 const lum=i=>(rgba[4*i]+rgba[4*i+1]+rgba[4*i+2])/3;
 for(let y=Math.max(1,start);y<Math.min(h-1,start+rows);y++)for(let x=2;x<w-2;x++){
  const i=y*w+x;let coherent=true;
  for(let dx=-2;dx<=2;dx++){const j=i+dx,v=src[j],a=src[j-w],b=src[j+w],c=(a+b)/2-v;if(v<160||a<190||b<190||Math.abs(a-b)>12||c<12||c>40){coherent=false;break;}}
  if(!coherent)continue;checked++;
  const c=(lum(i-w)+lum(i+w))/2-lum(i);
  if(c<=0){failed++;return {checked,failed};}
 }
 return {checked,failed};
}
