export const modes=['original','magic-color','grayscale','fine-text','p32'];
export function fixture(w,h,kind='document'){
 const d=new Uint8Array(w*h*4);let seed=42;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4,v=x<w*.1||x>=w*.9||y<h*.1||y>=h*.9?45:y%32<3&&x%60<40?60:Math.round(155+80*x/w);
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  d[i]=v;d[i+1]=kind==='color'?Math.max(0,v-(seed>>>27)):v;d[i+2]=kind==='color'?Math.min(255,v+(seed>>>28)):v;d[i+3]=kind==='color'?seed>>>24:255;
 }return d;
}
