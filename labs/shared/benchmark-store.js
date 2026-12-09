import {normalize} from './report-model.js';
const DB='cupe-benchmark-center-v1',MAX_RECORDS=200,MAX_TOTAL=24*1048576,MAX_REPORT=4*1048576;
export const limits={records:MAX_RECORDS,totalBytes:MAX_TOTAL,reportBytes:MAX_REPORT};
let opening;
function open(){return opening??=new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{const db=req.result;db.createObjectStore('meta',{keyPath:'id'});db.createObjectStore('raw');};req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Close other CUPE tabs and retry.'));req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};}).catch(e=>{opening=null;throw e;});}
const request=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??Error('Storage transaction aborted'));tx.onerror=()=>{};});
export async function listReports(){const db=await open(),tx=db.transaction('meta','readonly');return request(tx.objectStore('meta').getAll());}
export async function readReport(id){const db=await open(),tx=db.transaction('raw','readonly');return request(tx.objectStore('raw').get(id));}
export async function saveReport(raw){
 const summary=normalize(raw),json=JSON.stringify(raw),encoded=new TextEncoder().encode(json);
 if(encoded.byteLength>MAX_REPORT)throw Error('Report exceeds 4 MiB limit.');
 const hash=await crypto.subtle.digest('SHA-256',encoded),id=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 const db=await open(),tx=db.transaction(['meta','raw'],'readwrite'),finished=done(tx),meta=tx.objectStore('meta'),records=await request(meta.getAll());
 let duplicate=records.some(r=>r.id===id),error=null;
 if(!duplicate){if(records.length>=MAX_RECORDS||records.reduce((n,r)=>n+r.bytes,0)+encoded.byteLength>MAX_TOTAL)error=Error('History capacity reached. Export and delete old records first.');else{meta.add({id,bytes:encoded.byteLength,addedAt:new Date().toISOString(),summary});tx.objectStore('raw').add(json,id);}}
 await finished;if(error)throw error;return {id,duplicate};
}
export async function removeReport(id){const db=await open(),tx=db.transaction(['meta','raw'],'readwrite'),finished=done(tx);tx.objectStore('meta').delete(id);tx.objectStore('raw').delete(id);await finished;}
export async function clearReports(){const db=await open(),tx=db.transaction(['meta','raw'],'readwrite'),finished=done(tx);tx.objectStore('meta').clear();tx.objectStore('raw').clear();await finished;}
export async function exportReports(){const db=await open(),tx=db.transaction('raw','readonly'),values=await request(tx.objectStore('raw').getAll());return new Blob(['{"schema":"cupe-benchmark-export-v1","reports":[',...values.flatMap((s,i)=>i?[',',s]:[s]),']}'],{type:'application/json'});}
