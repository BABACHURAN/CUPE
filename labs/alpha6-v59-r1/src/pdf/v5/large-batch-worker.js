import {writeCanonicalBatch} from './large-batch-core.js';
// Each worker handles exactly one batch or finalization. No shared live parser.
self.onmessage=async({data:m})=>{
 let handle;
 try{
  handle=await m.fileHandle.createSyncAccessHandle();
  let result;
  if(m.kind==='batch'){
   result=await writeCanonicalBatch(m.source,{handle,startPage:m.startPage,position:m.position,maxBatchPages:m.maxBatchPages,maxBatchBytes:m.maxBatchBytes,budget:m.budget,mode:m.mode,dedupIndex:m.dedupIndex});
  }else if(m.kind==='finalize'){
   const {position,count,offsets,sourceBytes}=m,n=3*count+3;
   if(!Number.isSafeInteger(count)||count<1||count>1000||handle.getSize()!==position||offsets.length!==n||offsets[0]!==0)throw Error('invalid final index');
   for(let i=1;i<n;i++)if(!Number.isSafeInteger(offsets[i])||offsets[i]<=offsets[i-1]||offsets[i]>=position)throw Error('invalid object offset');
   const xref='xref\n0 '+n+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+n+' /Root 1 0 R >>\nstartxref\n'+position+'\n%%EOF\n';
   const bytes=new TextEncoder().encode(xref);
   if(position+bytes.length>=sourceBytes)throw Error('output-not-smaller');
   let at=0;while(at<bytes.length){const written=handle.write(bytes.subarray(at),{at:position+at});if(!Number.isSafeInteger(written)||written<=0||written>bytes.length-at)throw Error('short-write');at+=written;}
   handle.flush();result={size:position+at};
  }else throw Error('unknown worker task');
  handle.close();handle=null;
  self.postMessage({ok:true,result});
 }catch(e){try{handle?.close();}catch{}self.postMessage({ok:false,error:String(e?.message??e)});}
};
