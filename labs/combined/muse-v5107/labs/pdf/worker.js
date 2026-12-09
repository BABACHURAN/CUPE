// CUPE V5.10.7 — Fresh classic worker for each phase. Reuse pinned QPDF WASM.
// No network in worker; engine bytes supplied by main after SHA-256 verification.
// V5.10.7 changes vs the V5.10.4/5 worker:
//  - string patch cap raised 8 -> 28 MiB (V5.10.2 streamed patch cap);
//  - new phase 'patch-opfs': the patch JSON is read back from the lab's OPFS
//    staging file (written incrementally by PatchJsonWriter on the main
//    thread), so the main thread never holds the whole patch string. The
//    worker still needs one MEMFS copy of the patch file (QPDF requirement);
//    that copy is bounded by the 28 MiB cap. If OPFS is unavailable inside
//    this worker, it throws 'patch-opfs-unavailable' and the lab falls back
//    to the string patch.
self.onmessage=async({data:m})=>{
 let url,wasmUrl,q;const start=performance.now(),lines=[];let logBytes=0;
 const log=(...s)=>{const t=s.map(String).join(' ');logBytes+=t.length;if(logBytes<=4096)lines.push(t);};
 try{
  console.log=console.error=log;url=URL.createObjectURL(new Blob([m.js],{type:'text/javascript'}));importScripts(url);
  if(typeof Module!=='function')throw Error('qpdf-module');
  // This pinned Emscripten build does not support wasmBinary. Its locateFile hook is supported.
  wasmUrl=URL.createObjectURL(new Blob([m.wasm],{type:'application/wasm'}));
  q=await Module({locateFile:path=>{if(path!=='qpdf.wasm')throw Error('unexpected-engine-asset');return wasmUrl;}});
  if(!(m.input instanceof Blob)||!m.input.size||m.input.size>48*1048576||!q.WORKERFS)throw Error('workerfs-input-budget-or-unavailable');
  const sourceTransport=m.input.size<= (m.fastCapBytes??0)?'memfs-buffer':'workerfs-blob';
  q.FS.mkdir('/source');if(sourceTransport==='memfs-buffer'){q.FS.writeFile('/source/in.pdf',new Uint8Array(await m.input.arrayBuffer()));}else{q.FS.mount(q.WORKERFS,{blobs:[{name:'in.pdf',data:m.input}]},'/source');}
  let args,out;
  if(m.phase==='inspect'){args=['--json','--json-stream-data=none','/source/in.pdf','/info.json'];out='/info.json';}
  else if(m.phase==='compress'){args=['--compress-streams=y','--decode-level=generalized','--recompress-flate','--compression-level=9','--object-streams=generate','/source/in.pdf','/out.pdf'];out='/out.pdf';}
  else if(m.phase==='extract'){const ids=m.objectIds??[m.objectId];if(!Array.isArray(ids)||ids.length<1||ids.length>4||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!/^obj:[1-9][0-9]* 0 R$/.test(id)))throw Error('object-id');args=['--json-output=2','--json-stream-data=inline','--decode-level=none',...ids.map(id=>'--json-object='+id.split(' ')[0].slice(4)),'/source/in.pdf','/info.json'];out='/info.json';}
  else if(m.phase==='patch'){if(typeof m.patch!=='string'||m.patch.length>28*1048576)throw Error('patch-budget');q.FS.writeFile('/patch.json',new TextEncoder().encode(m.patch));args=['--update-from-json=/patch.json','--min-version=1.4','--stream-data=preserve','--object-streams=generate','/source/in.pdf','/out.pdf'];out='/out.pdf';}
  else if(m.phase==='patch-opfs'){
   if(!self.navigator?.storage?.getDirectory)throw Error('patch-opfs-unavailable');
   let patchBytes;
   try{
    const root=await self.navigator.storage.getDirectory();
    const dir=await root.getDirectoryHandle('cupe-v5107-staging').then(d=>d.getDirectoryHandle(m.runId));
    const fh=await dir.getFileHandle(m.patchName);
    const f=await fh.getFile();patchBytes=await f.arrayBuffer();
   }catch(e){throw Error('patch-opfs-unavailable');}
   if(!patchBytes||patchBytes.byteLength>28*1048576)throw Error('patch-budget');
   q.FS.writeFile('/patch.json',new Uint8Array(patchBytes));
   args=['--update-from-json=/patch.json','--min-version=1.4','--stream-data=preserve','--object-streams=generate','/source/in.pdf','/out.pdf'];out='/out.pdf';
  }
  else if(m.phase==='check'){args=['--check','/source/in.pdf'];}
  else throw Error('invalid-phase');
  let code=0;try{const r=q.callMain(args);if(typeof r==='number')code=r;}catch(e){code=typeof e?.status==='number'?e.status:1;}
  if(code!==0)throw Error('qpdf-exit-'+code);
  let result=null;if(out){const limit=m.phase==='inspect'?(m.input.size>16*1048576?12:4)*1048576:m.phase==='extract'?12*1048576:m.input.size;const n=q.FS.stat(out).size;if(n<1||n>limit)throw Error(m.phase==='inspect'?'inspection-budget:'+n:'result-budget:'+n);const bytes=q.FS.readFile(out);result=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);}
  const wasmLinearBytes=q.HEAPU8?.buffer?.byteLength??null;
  const metrics={sourceTransport,sourceBytes:m.input.size,elapsedMs:performance.now()-start,wasmLinearBytes,workerHeapBytes:performance.memory?.usedJSHeapSize??null};
  postMessage({ok:true,result,metrics},result?[result]:[]);
 }catch(e){postMessage({ok:false,error:String(e?.message??e).slice(0,180)});}
 finally{if(url)URL.revokeObjectURL(url);if(wasmUrl)URL.revokeObjectURL(wasmUrl);}
};
