// Benchmark-only adapter for Doxa f95c0c04a49287d17f53c7582162ef6278309b6f.
export const DOXA_REVISION="f95c0c04a49287d17f53c7582162ef6278309b6f";
export function doxaSauvola(module,input,width,height,{radius=15,k=.2,R=128}={}){
  if(!(input instanceof Uint8Array)||!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||
     width<31||height<31||width*height!==input.length||input.length>16_777_216||
     radius!==15||k!==.2||R!==128)throw new RangeError("CBS Doxa smoke supports 31x31 or larger, radius 15, k=.2, R=128 only");
  const t=performance.now();
  let src=0,dst=0,engine;
  try{
    src=module._malloc(input.length);
    dst=module._malloc(input.length);
    if(!src||!dst)throw new Error("Doxa WASM allocation failed");
    module.HEAPU8.set(input,src);
    engine=new module.Binarization(module.Binarization.Algorithms.SAUVOLA);
    engine.initialize(src,width,height);
    const start=performance.now();
    engine.toBinary(dst,JSON.stringify({window:31,k}));
    const callMs=performance.now()-start;
    const output=module.HEAPU8.slice(dst,dst+input.length);
    return {output,callMs,adapterBeforeCleanupMs:performance.now()-t,wasmHeapBytes:module.HEAPU8.buffer.byteLength};
  }finally{
    try{engine?.delete();}finally{try{if(dst)module._free(dst);}finally{if(src)module._free(src);}}
  }
}
