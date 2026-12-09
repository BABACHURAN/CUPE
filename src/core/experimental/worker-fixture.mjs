// Same deterministic kernel for every worker configuration. Node harness only.
import {parentPort} from 'node:worker_threads';
parentPort.on('message',({id,payload})=>{
  if(payload.crash)throw new Error('injected crash');
  if(payload.hang)return;
  const data=new Uint8Array(payload.buffer);let sum=0;
  for(let i=0;i<data.length;i++){data[i]=(data[i]*3+17)&255;sum=(sum+data[i])>>>0;}
  parentPort.postMessage({id,ok:true,value:sum});
});
