import {parentPort,workerData} from 'node:worker_threads';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {runDocument,mountMemory,verifyAssets} from './engine.mjs';
const require=createRequire(import.meta.url);let used=false;
parentPort.on('message',async({id,payload})=>{try{if(used)throw Error('One job per worker');used=true;const jsPath=resolve(workerData.assetDir,'qpdf.cjs'),wasmPath=resolve(workerData.assetDir,'qpdf.wasm');const [j,w]=await Promise.all([readFile(jsPath),readFile(wasmPath)]);const js=Uint8Array.from(j).buffer,wasm=Uint8Array.from(w).buffer;await verifyAssets({js,wasm});const q=await require(jsPath)({wasmBinary:new Uint8Array(wasm),locateFile:()=>wasmPath,print:()=>{},printErr:()=>{}});const value=await runDocument({q,input:payload.input,mode:payload.mode,mount:mountMemory});parentPort.postMessage({id,ok:true,value},value.bytes?[value.bytes]:[]);}catch(e){parentPort.postMessage({id,ok:false,error:String(e?.message??e).slice(0,180)});}});
