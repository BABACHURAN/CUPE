import {processDocumentLowMemory} from '../scanner/scanner-low-memory.mjs';
export async function scanRequest({id,payload},send){try{
 const {buffer,w,h,corners,mode,budgetBytes}=payload;
 const r=await processDocumentLowMemory(new Uint8Array(buffer),w,h,corners,mode,{confirmed:true,budgetBytes});
 const data=r.png??r.pixels;send({id,ok:true,value:{width:r.width,height:r.height,channels:r.channels,estimatedBytes:r.estimatedBytes,png:!!r.png,buffer:data.buffer}},[data.buffer]);
}catch(e){send({id,ok:false,error:String(e?.message??e)});}}
