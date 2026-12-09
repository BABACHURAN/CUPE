import {parentPort} from 'node:worker_threads';
import {transform} from './pipeline-kernels.mjs';
parentPort.on('message',({id,payload})=>{try{const out=transform(payload);parentPort.postMessage({id,ok:true,value:out.buffer},[out.buffer]);}catch(e){parentPort.postMessage({id,ok:false,error:String(e)});}});
