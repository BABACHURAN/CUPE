// Two deterministic grayscale kernels. Not the production Sauvola or JPEG codecs.
export function transform({kind,width,height,buffer}){
  const input=new Uint8Array(buffer);
  if(input.length!==width*height||width%2||height%2)throw Error('Invalid raster');
  if(kind==='threshold'){for(let i=0;i<input.length;i++)input[i]=input[i]>=128?255:0;return input;}
  if(kind==='resize'){const out=new Uint8Array(input.length/4);let k=0;for(let y=0;y<height;y+=2)for(let x=0;x<width;x+=2){const i=y*width+x;out[k++]=(input[i]+input[i+1]+input[i+width]+input[i+width+1]+2)>>2;}return out;}
  throw Error('Unknown kernel');
}
export const sample=(i,seed)=>(Math.imul(i,31)^(i>>>5)^Math.imul(seed,17))&255;
export function createRasterDriver(kind){return {
  estimate({width,height}){return width*height*2;},
  async process(item,ctx){const n=item.width*item.height,a=ctx.pool.acquire(n);let buffer;
    try{for(let i=0;i<n;i++)a.view[i]=sample(i,item.seed);buffer=a.view.slice().buffer;}finally{a.release();}
    return new Uint8Array(await ctx.worker({kind,width:item.width,height:item.height,buffer},{transfer:[buffer],timeoutMs:10000}));},
  verify(item,out){const {width,height,seed}=item;const n=width*height;
    if(out.length!==(kind==='threshold'?n:n/4))return false;
    if(kind==='threshold'){for(let i=0;i<n;i++)if(out[i] !== (sample(i,seed)<128?0:255))return false;}
    else{for(let i=0;i<out.length;i++){const x=2*(i%(width/2)),y=2*Math.floor(i/(width/2)),p=y*width+x;
      if(out[i]!==Math.round((sample(p,seed)+sample(p+1,seed)+sample(p+width,seed)+sample(p+width+1,seed))/4))return false;}}
    return true;
  }
};}
