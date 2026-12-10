// CUPE research worker. Lossless rewrite only; no full semantic guarantee.
// Install the message handler before any asynchronous WASM initialization.
let PDFDocument, Stream;
let phase='ready';
const stage=name=>{phase=name;postMessage({type:'stage',phase:name});};
const LIMIT=1536*1048576;
function open(file){
 const reader=new FileReaderSync();let cached=null,start=0;
 const stream=new Stream({fileSize:()=>file.size,close(){cached=null},read(memory,offset,length,position){
  if(!Number.isSafeInteger(position)||position<0||position>file.size||length<0||length>65536)return -1;
  const n=Math.min(length,file.size-position);if(!n)return 0;
  if(!cached||position<start||position+n>start+cached.length){start=position;cached=new Uint8Array(reader.readAsArrayBuffer(file.slice(start,Math.min(file.size,start+Math.max(n,262144)))))}
  memory.set(cached.subarray(position-start,position-start+n),offset);return n;
 }});
 try{return new PDFDocument(stream)}finally{stream.destroy()}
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
  stage('source-open');doc=open(file);stage('source-inspect');const pages=inspect(doc);
  stage('storage-open');
  dir=await navigator.storage.getDirectory();const handle=await dir.getFileHandle(name,{create:true});sync=await handle.createSyncAccessHandle();sync.truncate(0);
  stage('compress');let written=0;const n=doc.saveToSink(file.size,effort,(bytes,offset)=>{
   if(offset!==written||bytes.byteLength>65536||written+bytes.byteLength>file.size)return false;
   const count=sync.write(bytes,{at:offset});if(count!==bytes.byteLength)return false;written+=count;return true;
  });
  stage('flush');sync.flush();sync.close();sync=null;doc.destroy();doc=null;
  const result=await handle.getFile();if(n!==written||result.size!==written||written>=file.size)throw Error('No smaller candidate');
  stage('output-verify');check=open(result);if(inspect(check)!==pages)throw Error('Page count changed');check.destroy();check=null;
  postMessage({type:'result',ok:true,name,inputBytes:file.size,outputBytes:written,pages,effort,ms:performance.now()-t,physicalRamMeasured:false,verification:'Reopen and conservative feature/page-count gate only; not full visual verification'});
 }catch(e){try{sync?.close()}catch{}sync=null;try{if(dir&&/^cupe-[a-f0-9-]{36}\.pdf$/.test(name))await dir.removeEntry(name)}catch{}postMessage({type:'result',ok:false,phase,error:String(e?.message??e)});}
 finally{try{check?.destroy()}finally{doc?.destroy()}}
};

// The parent sends exactly one job only after this handshake.
postMessage({type:'ready'});
