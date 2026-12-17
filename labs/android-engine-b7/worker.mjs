// CUPE research worker. Standard/Maximum are lossless; Balanced (effort 50)
// re-encodes eligible images as JPEG quality 72 and is lossy by design.
// Install the message handler before any asynchronous WASM initialization.
let PDFDocument, Stream;
let phase='ready';
let jobT0=0;const marks=[];
const stage=name=>{phase=name;const now=performance.now();marks.push([name,now]);postMessage({type:'stage',phase:name,atMs:jobT0?Math.round(now-jobT0):0});};
function phaseReport(end){const phasesMs={},phaseMarksMs={};for(let i=0;i<marks.length;i++){const [name,at]=marks[i];phaseMarksMs[name]=Math.round(at-jobT0);const next=i+1<marks.length?marks[i+1][1]:end;phasesMs[name]=Math.round(next-at);}return {phasesMs,phaseMarksMs};}
const LIMIT=1536*1048576;
const SMALL_INPUT=16*1048576, BLOCK=1048576, CACHE_BLOCKS=8, SINK_BLOCK=65536;
function open(file,stats){
 const reader=new FileReaderSync();
 let whole=file.size<=SMALL_INPUT?new Uint8Array(reader.readAsArrayBuffer(file)):null;
 const cache=new Map();
 stats.transport=whole?'small-buffer':'range-lru';
 stats.readCalls=whole?1:0;stats.sourceBytes=whole?whole.byteLength:0;stats.cacheHits=0;
 stats.cacheMisses=0;stats.evictions=0;stats.readMs=0;stats.cacheBlocks=CACHE_BLOCKS;stats.blockBytes=BLOCK;
 const stream=new Stream({fileSize:()=>file.size,close(){whole=null;cache.clear()},read(memory,offset,length,position){
  if(!Number.isSafeInteger(position)||position<0||position>file.size||!Number.isSafeInteger(length)||length<0||length>65536)return -1;
  const n=Math.min(length,file.size-position);if(!n)return 0;
  if(whole){stats.cacheHits++;memory.set(whole.subarray(position,position+n),offset);return n}
  let copied=0;
  while(copied<n){
   const pos=position+copied,base=Math.floor(pos/BLOCK)*BLOCK;
   let bytes=cache.get(base);
   if(bytes){cache.delete(base);stats.cacheHits++}
   else{stats.cacheMisses++;if(cache.size>=CACHE_BLOCKS){cache.delete(cache.keys().next().value);stats.evictions++}const rt=performance.now();bytes=new Uint8Array(reader.readAsArrayBuffer(file.slice(base,Math.min(file.size,base+BLOCK))));stats.readMs+=performance.now()-rt;stats.readCalls++;stats.sourceBytes+=bytes.byteLength}
   cache.set(base,bytes);
   const take=Math.min(n-copied,bytes.length-(pos-base));if(take<=0)return -1;
   memory.set(bytes.subarray(pos-base,pos-base+take),offset+copied);copied+=take;
  }
  return n;
 }});
 try{return new PDFDocument(stream)}finally{stream.destroy()}
}
function bufferedSink(sync,limit){
 const buffer=new Uint8Array(SINK_BLOCK);let accepted=0,persisted=0,used=0,callbacks=0,writes=0,writeMs=0;
 function flush(){if(!used)return true;const wt=performance.now();const n=sync.write(buffer.subarray(0,used),{at:persisted});writeMs+=performance.now()-wt;writes++;if(n!==used)return false;persisted+=n;used=0;return true}
 return {write(bytes,offset){
   callbacks++;if(offset!==accepted||bytes.byteLength>SINK_BLOCK||accepted+bytes.byteLength>limit)return false;
   let pos=0;
   while(pos<bytes.length){const take=Math.min(bytes.length-pos,buffer.length-used);buffer.set(bytes.subarray(pos,pos+take),used);used+=take;pos+=take;accepted+=take;if(used===buffer.length&&!flush())return false}
   return true;
 },finish(){if(!flush()||persisted!==accepted)throw Error('Short staged output write');return {written:persisted,callbacks,physicalWrites:writes,writeMs:Math.round(writeMs)}}};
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
// Bounded passive preferences and standard Info strings. No actions, streams,
// arbitrary extension keys, or nested dictionaries are admitted by this path.
function passiveSnapshot(trailer,root,pages){
 const fail=key=>{throw Error('Unsupported passive feature: '+key)};
 const bools=new Set(['HideToolbar','HideMenubar','HideWindowUI','FitWindow','CenterWindow','DisplayDocTitle','PickTrayByPDFSize']);
 const boxes=['MediaBox','CropBox','BleedBox','TrimBox','ArtBox'];
 const enums={NonFullScreenPageMode:['UseNone','UseOutlines','UseThumbs','UseOC'],Direction:['L2R','R2L'],ViewArea:boxes,ViewClip:boxes,PrintArea:boxes,PrintClip:boxes,PrintScaling:['None','AppDefault'],Duplex:['Simplex','DuplexFlipShortEdge','DuplexFlipLongEdge']};
 const boundedName=(v,allowed,k)=>{if(!v.isName()||!allowed.includes(v.asName()))fail(k);return v.asName()};
 const dict=(obj,key,read)=>withObj(obj,key,v=>{
  if(v.isNull())return null;
  if(!v.isDictionary()||v.isStream())fail(key);
  const entries=[];v.forEach((x,k)=>{try{if(entries.length>=32)fail(key);entries.push([k,read(x,k)])}finally{x.destroy()}});
  return entries.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
 });
 const preferences=dict(root,'ViewerPreferences',(v,k)=>{
  if(bools.has(k)){if(!v.isBoolean())fail('ViewerPreferences/'+k);return v.asBoolean()}
  if(Object.hasOwn(enums,k))return boundedName(v,enums[k],'ViewerPreferences/'+k);
  if(k==='NumCopies'){const n=v.asNumber();if(!v.isInteger()||!Number.isSafeInteger(n)||n<1||n>10000)fail('ViewerPreferences/'+k);return n}
  if(k==='PrintPageRange'){
   if(!v.isArray()||v.length<2||v.length>2048||v.length%2)fail('ViewerPreferences/'+k);
   const arr=[];for(let i=0;i<v.length;i++)arr.push(withObj(v,i,x=>{const n=x.asNumber();if(!x.isInteger()||!Number.isSafeInteger(n)||n<1||n>pages)fail('ViewerPreferences/'+k);return n}));
   for(let i=0;i<arr.length;i+=2)if(arr[i]>arr[i+1]||(i&&arr[i]<=arr[i-1]))fail('ViewerPreferences/'+k);
   return arr;
  }
  if(k==='Enforce'){
   if(!v.isArray()||v.length>16)fail('ViewerPreferences/'+k);
   const arr=[];for(let i=0;i<v.length;i++)arr.push(withObj(v,i,x=>boundedName(x,['PrintScaling'],'ViewerPreferences/'+k)));return arr;
  }
  fail('ViewerPreferences/'+k);
 });
 let bytes=0;
 const info=dict(trailer,'Info',(v,k)=>{
  if(k==='Trapped')return boundedName(v,['True','False','Unknown'],'Info/'+k);
  if(!['Title','Author','Subject','Keywords','Creator','Producer','CreationDate','ModDate'].includes(k)||!v.isString())fail('Info/'+k);
  const b=v.asByteString();bytes+=b.length;if(b.length>16384||bytes>65536)fail('Info/'+k);return Array.from(b);
 });
 const layout=withObj(root,'PageLayout',v=>v.isNull()?null:boundedName(v,['SinglePage','OneColumn','TwoColumnLeft','TwoColumnRight','TwoPageLeft','TwoPageRight'],'PageLayout'));
 const mode=withObj(root,'PageMode',v=>v.isNull()?null:boundedName(v,['UseNone','UseOutlines','UseThumbs','FullScreen','UseOC','UseAttachments'],'PageMode'));
 return {signature:JSON.stringify([preferences,info,layout,mode]),viewerPreferences:preferences!==null,documentInfo:info!==null};
}
function inspect(doc){
 if(doc.needsPassword()||doc.wasRepaired())throw Error('Encrypted or repaired PDF');
 const pages=doc.countPages();if(pages<1||pages>1000||doc.countObjects()>30000)throw Error('Research admission limit');
 const trailer=doc.getTrailer();let root,outline,passive;const blockers=new Set();
 try{if(has(trailer,'Encrypt'))throw Error('Encrypted PDF');root=trailer.get('Root');
 for(const key of ['AcroForm','Perms','Names','Dests','OpenAction','AA','StructTreeRoot','OCProperties','Metadata','AF','Collection','PageLabels','OutputIntents'])if(has(root,key))blockers.add('Protected feature: '+key);
 try{outline=outlineSnapshot(doc,root,pages)}catch(e){blockers.add(String(e.message??e))}
 try{passive=passiveSnapshot(trailer,root,pages)}catch(e){blockers.add(String(e.message??e))}
 }finally{root?.destroy();trailer.destroy()}
 for(let i=0;i<pages;i++){const page=doc.findPage(i);try{for(const key of ['Annots','AA','AF','Metadata','PieceInfo','VP'])if(has(page,key))blockers.add('Protected page feature: '+key)}finally{page.destroy()}}
 if(blockers.size)throw Error([...blockers].join('; '));
 return {pages,outline,passive};
}

// Balanced mode: re-encode eligible image XObjects as JPEG. Lossy, explicit
// user choice only; an image is replaced only when the new stream is at
// least 5% smaller. Masks, SMask, non-8bpc and non-RGB/Gray images are
// left untouched.
function recompressImages(doc,quality=72,maxDim=1754){
 const stats={imagesSeen:0,imagesRecompressed:0,imagesDownscaled:0,imageBytesBefore:0,imageBytesAfter:0,jpegQuality:quality,maxDimension:maxDim};
 const total=doc.countObjects();
 for(let i=1;i<total;i++){
  const ref=doc.newIndirect(i);let o=null;
  try{
   o=ref.resolve();if(!o.isDictionary())continue;
   const sub=o.get('Subtype');const isImage=!sub.isNull()&&sub.isName()&&sub.asName()==='Image';sub.destroy();
   if(!isImage)continue;
   stats.imagesSeen++;
   const cs=o.get('ColorSpace');const csName=!cs.isNull()&&cs.isName()?cs.asName():null;cs.destroy();
   const bpc=o.get('BitsPerComponent');const bpcVal=bpc.isNull()?8:bpc.asNumber();bpc.destroy();
   const w=o.get('Width'),h=o.get('Height'),len=o.get('Length');
   const width=w.isNull()?0:w.asNumber(),height=h.isNull()?0:h.asNumber(),cur=len.isNull()?0:len.asNumber();
   w.destroy();h.destroy();len.destroy();
   if(!['DeviceRGB','DeviceGray'].includes(csName)||bpcVal!==8)continue;
   if(has(o,'SMask')||has(o,'Mask'))continue;
   const im=o.get('ImageMask');const isMask=!im.isNull()&&im.isBoolean()&&im.asBoolean();im.destroy();
   if(isMask||width<1||height<1||width*height>40000000||cur<20480)continue;
   const img=doc.loadImage(ref);let pix=null,small=null;
   try{pix=img.toPixmap();
    // Cap the long side at 1754 px (A4 at 150 dpi): scanned pages are often
    // 250+ dpi, and pixels beyond print/screen need dominate file size.
    let outPix=pix,nw=width,nh=height;
    if(Math.max(width,height)>maxDim){const scale=maxDim/Math.max(width,height);
     nw=Math.max(1,Math.round(width*scale));nh=Math.max(1,Math.round(height*scale));
     small=pix.warp([[0,0],[width,0],[width,height],[0,height]],nw,nh);outPix=small;}
    const jpg=outPix.asJPEG(quality);
    if(jpg.length<cur*0.95){o.put('Filter','DCTDecode');o.delete('DecodeParms');
     o.put('Width',nw);o.put('Height',nh);ref.writeRawStream(jpg);
     stats.imagesRecompressed++;if(small)stats.imagesDownscaled++;
     stats.imageBytesBefore+=cur;stats.imageBytesAfter+=jpg.length;}
   }finally{small?.destroy();pix?.destroy();img.destroy();}
  }catch{/* one bad image must not fail the document; it stays untouched */}
  finally{o?.destroy();ref.destroy();}
 }
 return stats;
}
let started=false;
self.onmessage=async({data})=>{
 if(started)return;started=true;
 let doc,check,sync,dir,t=0,outputIO=null,written=null,imageStats=null,coreBudget=null,budgetLease=null;const sourceIO={},verifyIO={};const {file,name,effort}=data;
 try{
  if(!(file instanceof File)||file.size<5||file.size>LIMIT||!/^cupe-[a-f0-9-]{36}\.pdf$/.test(name)||![0,25,50,100].includes(effort))throw Error('Invalid research job');
  t=performance.now();jobT0=t;marks.length=0;stage('wasm-loading');
  ({PDFDocument,Stream}=await import('./engine/mupdf.js'));
  if(typeof PDFDocument.prototype.saveToSink!=='function')throw Error('Streaming WASM binding missing');
  stage('core-budget');
  try{const core=await import(new URL('../combined/src/core/index.js',self.location.href));
   const budget=core.createBudget(64*1048576);
   const transportBytes=(file.size<=SMALL_INPUT?file.size:CACHE_BLOCKS*BLOCK)+SINK_BLOCK;
   budgetLease=budget.reserve(transportBytes);
   coreBudget={version:core.CORE_API_VERSION,capacityBytes:64*1048576,reservedBytes:transportBytes,peakBytes:budget.peak,trackedBytesNotRam:true};
  }catch(e){coreBudget={error:String(e?.message??e)}}
  stage('source-open');doc=open(file,sourceIO);stage('source-inspect');const before=inspect(doc),pages=before.pages;
  if(effort===50||effort===25){stage('recompress-images');imageStats=effort===50?recompressImages(doc,72,1754):recompressImages(doc,55,1240);}
  stage('storage-open');
  dir=await navigator.storage.getDirectory();const handle=await dir.getFileHandle(name,{create:true});sync=await handle.createSyncAccessHandle();sync.truncate(0);
  stage('compress');const sink=bufferedSink(sync,file.size);
  const n=doc.saveToSink(file.size,effort===50||effort===25?0:effort,(bytes,offset)=>sink.write(bytes,offset));
  stage('flush');outputIO=sink.finish();written=outputIO.written;sync.flush();sync.close();sync=null;doc.destroy();doc=null;
  const result=await handle.getFile();if(n!==written||result.size!==written||written>=file.size)throw Error('No smaller candidate');
  stage('output-verify');check=open(result,verifyIO);const after=inspect(check);if(after.pages!==pages)throw Error('Page count changed');if(after.outline.signature!==before.outline.signature)throw Error('Bookmark integrity check failed');if(after.passive.signature!==before.passive.signature)throw Error('Viewer preference or document info integrity check failed');check.destroy();check=null;
  const end=performance.now();postMessage({type:'result',ok:true,name,inputBytes:file.size,outputBytes:written,pages,bookmarksVerified:before.outline.count,viewerPreferencesVerified:before.passive.viewerPreferences,documentInfoVerified:before.passive.documentInfo,effort,mode:effort===50?'balanced-lossy':effort===25?'extreme-lossy':effort===100?'maximum-lossless':'standard-lossless',imageStats,coreBudget,sourceIO,outputIO,verifyIO,...phaseReport(end),ms:end-t,physicalRamMeasured:false,verification:'Reopen, page count, supported local bookmarks, passive viewer preferences and standard document info verified; not full visual verification'});
 }catch(e){try{sync?.close()}catch{}sync=null;try{if(dir&&/^cupe-[a-f0-9-]{36}\.pdf$/.test(name))await dir.removeEntry(name)}catch{}postMessage({type:'result',ok:false,phase,error:String(e?.message??e),effort,imageStats,coreBudget,inputBytes:file?.size??null,outputBytes:written,sourceIO,outputIO,verifyIO,...(t?phaseReport(performance.now()):{}),ms:t?performance.now()-t:null,physicalRamMeasured:false});}
 finally{try{budgetLease?.release()}catch{}try{check?.destroy()}finally{doc?.destroy()}}
};

// The parent sends exactly one job only after this handshake.
postMessage({type:'ready'});
