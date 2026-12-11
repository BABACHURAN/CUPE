// CUPE research worker. Lossless rewrite only; no full semantic guarantee.
// Install the message handler before any asynchronous WASM initialization.
let PDFDocument, Stream;
let phase='ready';
const stage=name=>{phase=name;postMessage({type:'stage',phase:name});};
const LIMIT=1536*1048576;
const SMALL_INPUT=8*1048576, BLOCK=262144, CACHE_BLOCKS=4, SINK_BLOCK=65536;
function open(file,stats){
 const reader=new FileReaderSync();
 let whole=file.size<=SMALL_INPUT?new Uint8Array(reader.readAsArrayBuffer(file)):null;
 const cache=new Map();
 stats.transport=whole?'small-buffer':'range-lru';
 stats.readCalls=whole?1:0;stats.sourceBytes=whole?whole.byteLength:0;stats.cacheHits=0;
 const stream=new Stream({fileSize:()=>file.size,close(){whole=null;cache.clear()},read(memory,offset,length,position){
  if(!Number.isSafeInteger(position)||position<0||position>file.size||!Number.isSafeInteger(length)||length<0||length>65536)return -1;
  const n=Math.min(length,file.size-position);if(!n)return 0;
  if(whole){stats.cacheHits++;memory.set(whole.subarray(position,position+n),offset);return n}
  let copied=0;
  while(copied<n){
   const pos=position+copied,base=Math.floor(pos/BLOCK)*BLOCK;
   let bytes=cache.get(base);
   if(bytes){cache.delete(base);stats.cacheHits++}
   else{if(cache.size>=CACHE_BLOCKS)cache.delete(cache.keys().next().value);bytes=new Uint8Array(reader.readAsArrayBuffer(file.slice(base,Math.min(file.size,base+BLOCK))));stats.readCalls++;stats.sourceBytes+=bytes.byteLength}
   cache.set(base,bytes);
   const take=Math.min(n-copied,bytes.length-(pos-base));if(take<=0)return -1;
   memory.set(bytes.subarray(pos-base,pos-base+take),offset+copied);copied+=take;
  }
  return n;
 }});
 try{return new PDFDocument(stream)}finally{stream.destroy()}
}
function bufferedSink(sync,limit){
 const buffer=new Uint8Array(SINK_BLOCK);let accepted=0,persisted=0,used=0,callbacks=0,writes=0;
 function flush(){if(!used)return true;const n=sync.write(buffer.subarray(0,used),{at:persisted});writes++;if(n!==used)return false;persisted+=n;used=0;return true}
 return {write(bytes,offset){
   callbacks++;if(offset!==accepted||bytes.byteLength>SINK_BLOCK||accepted+bytes.byteLength>limit)return false;
   let pos=0;
   while(pos<bytes.length){const take=Math.min(bytes.length-pos,buffer.length-used);buffer.set(bytes.subarray(pos,pos+take),used);used+=take;pos+=take;accepted+=take;if(used===buffer.length&&!flush())return false}
   return true;
 },finish(){if(!flush()||persisted!==accepted)throw Error('Short staged output write');return {written:persisted,callbacks,physicalWrites:writes}}};
}
function has(obj,key){const child=obj.get(key);try{return !child.isNull()}finally{child.destroy()}}
function inspect(doc){
 if(doc.needsPassword()||doc.wasRepaired())throw Error('Encrypted or repaired PDF');
 const pages=doc.countPages();if(pages<1||pages>1000||doc.countObjects()>30000)throw Error('Research admission limit');
 const trailer=doc.getTrailer();let root;
 try{if(has(trailer,'Encrypt'))throw Error('Encrypted PDF');root=trailer.get('Root');
 for(const key of ['AcroForm','Perms','Names','Outlines','OpenAction','AA','StructTreeRoot','OCProperties','Metadata','AF','Collection','PageLabels','ViewerPreferences','OutputIntents'])if(has(root,key))throw Error('Protected feature: '+key);
 }finally{root?.destroy();trailer.destroy()}
 for(let i=0;i<pages;i++){const page=doc.findPage(i);try{for(const key of ['Annots','AA','AF','Metadata','PieceInfo','VP'])if(has(page,key))throw Error('Protected page feature: '+key)}finally{page.destroy()}}
 return pages;
}
let started=false;
self.onmessage=async({data})=>{
 if(started)return;started=true;
 let doc,check,sync,dir;const {file,name,effort}=data;
 try{
  if(!(file instanceof File)||file.size<5||file.size>LIMIT||!/^cupe-[a-f0-9-]{36}\.pdf$/.test(name)||![0,100].includes(effort))throw Error('Invalid research job');
  const t=performance.now();stage('wasm-loading');
  ({PDFDocument,Stream}=await import('./engine/mupdf.js'));
  if(typeof PDFDocument.prototype.saveToSink!=='function')throw Error('Streaming WASM binding missing');
  const sourceIO={},verifyIO={};stage('source-open');doc=open(file,sourceIO);stage('source-inspect');const pages=inspect(doc);
  stage('storage-open');
  dir=await navigator.storage.getDirectory();const handle=await dir.getFileHandle(name,{create:true});sync=await handle.createSyncAccessHandle();sync.truncate(0);
  stage('compress');const sink=bufferedSink(sync,file.size);
  const n=doc.saveToSink(file.size,effort,(bytes,offset)=>sink.write(bytes,offset));
  stage('flush');const outputIO=sink.finish(),written=outputIO.written;sync.flush();sync.close();sync=null;doc.destroy();doc=null;
  const result=await handle.getFile();if(n!==written||result.size!==written||written>=file.size)throw Error('No smaller candidate');
  stage('output-verify');check=open(result,verifyIO);if(inspect(check)!==pages)throw Error('Page count changed');check.destroy();check=null;
  postMessage({type:'result',ok:true,name,inputBytes:file.size,outputBytes:written,pages,effort,sourceIO,outputIO,verifyIO,ms:performance.now()-t,physicalRamMeasured:false,verification:'Reopen and conservative feature/page-count gate only; not full visual verification'});
 }catch(e){try{sync?.close()}catch{}sync=null;try{if(dir&&/^cupe-[a-f0-9-]{36}\.pdf$/.test(name))await dir.removeEntry(name)}catch{}postMessage({type:'result',ok:false,phase,error:String(e?.message??e)});}
 finally{try{check?.destroy()}finally{doc?.destroy()}}
};

// The parent sends exactly one job only after this handshake.
postMessage({type:'ready'});
