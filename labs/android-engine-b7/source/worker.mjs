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
// Admit only bounded, explicit local GoTo bookmarks. Preserve hierarchy,
// titles (raw bytes), destinations, view parameters, count and style.
// Unsupported actions, named destinations and malformed trees remain rejected.
function withObj(obj,key,fn){const value=obj.get(key);try{return fn(value)}finally{value.destroy()}}
function requireOutline(ok){if(!ok)throw Error('Protected feature: Outlines (unsupported or malformed bookmark)')}
function outlineKeys(obj,allowed){
 requireOutline(obj.isDictionary()&&!obj.isStream());
 obj.forEach((v,k)=>{try{requireOutline(allowed.includes(k))}finally{v.destroy()}});
}
function optionalNumber(obj,key,integer=false){return withObj(obj,key,v=>{
 if(v.isNull())return null;
 requireOutline(integer?v.isInteger():v.isNumber());const n=v.asNumber();requireOutline(Number.isFinite(n));return n;
})}
function refId(v){if(v.isNull())return null;requireOutline(v.isIndirect());const n=v.asIndirect();requireOutline(n>0);return n}
function outlineSnapshot(doc,root,pages){
 return withObj(root,'Outlines',tree=>{
  if(tree.isNull())return {count:0,signature:'none'};
  const pageIds=new Map();
  for(let i=0;i<pages;i++){const p=doc.findPage(i);try{const id=refId(p);requireOutline(id!==null&&!pageIds.has(id));pageIds.set(id,i)}finally{p.destroy()}}
  const seen=new Set();let count=0,titleBytes=0;
  const ref=(o,k)=>withObj(o,k,refId);
  const named=(o,k,expected)=>withObj(o,k,v=>{if(!v.isNull())requireOutline(v.isName()&&v.asName()===expected)});
  const dest=v=>{
   requireOutline(v.isArray()&&v.length>=2&&v.length<=6);
   const target=withObj(v,0,refId);requireOutline(pageIds.has(target));
   const mode=withObj(v,1,x=>{requireOutline(x.isName());return x.asName()});
   const sizes={XYZ:5,Fit:2,FitH:3,FitV:3,FitR:6,FitB:2,FitBH:3,FitBV:3};
   requireOutline(Object.hasOwn(sizes,mode)&&v.length===sizes[mode]);
   const args=[];for(let i=2;i<v.length;i++)args.push(withObj(v,i,x=>{if(x.isNull()){requireOutline(mode!=='FitR');return null}requireOutline(x.isNumber());const n=x.asNumber();requireOutline(Number.isFinite(n));return n}));
   return [pageIds.get(target),mode,args];
  };
  const walk=(parent,depth)=>{
   requireOutline(depth<=32);const parentId=refId(parent);requireOutline(parentId!==null);
   const first=ref(parent,'First'),last=ref(parent,'Last');requireOutline((first===null)===(last===null));
   let next=parent.get('First'),previous=null;const items=[];
   try{while(!next.isNull()){
    const id=refId(next);requireOutline(!seen.has(id)&&++count<=2048);seen.add(id);
    outlineKeys(next,['Title','Parent','Prev','Next','First','Last','Count','Dest','A','C','F']);
    requireOutline(ref(next,'Parent')===parentId&&ref(next,'Prev')===previous);
    const title=withObj(next,'Title',x=>{requireOutline(x.isString());const b=x.asByteString();titleBytes+=b.length;requireOutline(b.length<=4096&&titleBytes<=262144);return Array.from(b)});
    const target=withObj(next,'Dest',d=>withObj(next,'A',a=>{
     requireOutline(d.isNull()!==a.isNull());
     if(!d.isNull())return ['Dest',dest(d)];
     outlineKeys(a,['S','D','Type']);named(a,'Type','Action');
     requireOutline(withObj(a,'S',x=>x.isName()&&x.asName()==='GoTo'));
     return ['GoTo',withObj(a,'D',dest)];
    }));
    const color=withObj(next,'C',v=>{if(v.isNull())return null;requireOutline(v.isArray()&&v.length===3);return [0,1,2].map(i=>withObj(v,i,x=>{requireOutline(x.isNumber());const n=x.asNumber();requireOutline(Number.isFinite(n)&&n>=0&&n<=1);return n}))});
    const flags=optionalNumber(next,'F',true);requireOutline(flags===null||(flags>=0&&flags<=3));
    const children=walk(next,depth+1);
    items.push([title,target,optionalNumber(next,'Count',true),color,flags,children]);
    previous=id;const following=next.get('Next');next.destroy();next=following;
   }requireOutline(previous===last);return items}finally{next.destroy()}
  };
  outlineKeys(tree,['Type','First','Last','Count']);named(tree,'Type','Outlines');
  const children=walk(tree,0);
  return {count,signature:JSON.stringify([optionalNumber(tree,'Count',true),children])};
 });
}
function inspect(doc){
 if(doc.needsPassword()||doc.wasRepaired())throw Error('Encrypted or repaired PDF');
 const pages=doc.countPages();if(pages<1||pages>1000||doc.countObjects()>30000)throw Error('Research admission limit');
 const trailer=doc.getTrailer();let root,outline;
 try{if(has(trailer,'Encrypt'))throw Error('Encrypted PDF');root=trailer.get('Root');
 for(const key of ['AcroForm','Perms','Names','Dests','OpenAction','AA','StructTreeRoot','OCProperties','Metadata','AF','Collection','PageLabels','ViewerPreferences','OutputIntents'])if(has(root,key))throw Error('Protected feature: '+key);
 outline=outlineSnapshot(doc,root,pages);
 }finally{root?.destroy();trailer.destroy()}
 for(let i=0;i<pages;i++){const page=doc.findPage(i);try{for(const key of ['Annots','AA','AF','Metadata','PieceInfo','VP'])if(has(page,key))throw Error('Protected page feature: '+key)}finally{page.destroy()}}
 return {pages,outline};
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
  const sourceIO={},verifyIO={};stage('source-open');doc=open(file,sourceIO);stage('source-inspect');const before=inspect(doc),pages=before.pages;
  stage('storage-open');
  dir=await navigator.storage.getDirectory();const handle=await dir.getFileHandle(name,{create:true});sync=await handle.createSyncAccessHandle();sync.truncate(0);
  stage('compress');const sink=bufferedSink(sync,file.size);
  const n=doc.saveToSink(file.size,effort,(bytes,offset)=>sink.write(bytes,offset));
  stage('flush');const outputIO=sink.finish(),written=outputIO.written;sync.flush();sync.close();sync=null;doc.destroy();doc=null;
  const result=await handle.getFile();if(n!==written||result.size!==written||written>=file.size)throw Error('No smaller candidate');
  stage('output-verify');check=open(result,verifyIO);const after=inspect(check);if(after.pages!==pages)throw Error('Page count changed');if(after.outline.signature!==before.outline.signature)throw Error('Bookmark integrity check failed');check.destroy();check=null;
  postMessage({type:'result',ok:true,name,inputBytes:file.size,outputBytes:written,pages,bookmarksVerified:before.outline.count,effort,sourceIO,outputIO,verifyIO,ms:performance.now()-t,physicalRamMeasured:false,verification:'Reopen, page count and supported explicit local bookmark structure/destinations verified; not full visual verification'});
 }catch(e){try{sync?.close()}catch{}sync=null;try{if(dir&&/^cupe-[a-f0-9-]{36}\.pdf$/.test(name))await dir.removeEntry(name)}catch{}postMessage({type:'result',ok:false,phase,error:String(e?.message??e)});}
 finally{try{check?.destroy()}finally{doc?.destroy()}}
};

// The parent sends exactly one job only after this handshake.
postMessage({type:'ready'});
