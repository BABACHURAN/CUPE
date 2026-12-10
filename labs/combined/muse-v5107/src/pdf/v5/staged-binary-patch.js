// C19.9.1: persist encoded streams, retain metadata only, mount Blob snapshots with WORKERFS.
export function createStagedBinaryPatch(dir,{maxBytes,maxFiles=4096}={}){
 if(!dir||!Number.isSafeInteger(maxBytes)||maxBytes<1||!Number.isSafeInteger(maxFiles)||maxFiles<1)throw Error('binary-staging-admission');
 const records=new Map();let total=0,tail=Promise.resolve();
 function persist(id,dict,bytes){
  const job=tail.then(async()=>{
   if(!/^obj:[1-9][0-9]* 0 R$/.test(id)||records.has(id)||!(bytes instanceof Uint8Array)||!bytes.length||!dict)throw Error('invalid-staged-stream');
   if(records.size>=maxFiles||total+bytes.byteLength>maxBytes)throw Error('binary-staging-budget');
   const name=`img_${records.size}.bin`,h=await dir.getFileHandle(name,{create:true});let w;
   try{w=await h.createWritable();await w.write(bytes);await w.close();w=null;}
   catch(e){if(w)await w.abort().catch(()=>{});await dir.removeEntry(name).catch(()=>{});throw e;}
   records.set(id,{name,dict,size:bytes.byteLength});total+=bytes.byteLength;
  });tail=job.catch(()=>{});return job;
 }
 async function build(header){
  await tail;if(header?.jsonversion!==2||typeof header.pdfversion!=='string')throw Error('patch-header');
  const objects={},datafileBlobs=[];
  for(const [id,r] of records){const file=await (await dir.getFileHandle(r.name)).getFile();if(file.size!==r.size)throw Error('binary-staging-size');objects[id]={stream:{dict:r.dict,datafile:'/df/'+r.name}};datafileBlobs.push({name:r.name,data:file});}
  const patchJson=JSON.stringify({qpdf:[{jsonversion:2,pdfversion:header.pdfversion},objects]});if(patchJson.length>8*1048576)throw Error('patch-budget');
  return {patchJson,datafileBlobs,totalDataBytes:total,entriesCount:records.size};
 }
 return {persist,build,stats:()=>({files:records.size,bytes:total,maxBytes,maxFiles,backend:'opfs'})};
}
