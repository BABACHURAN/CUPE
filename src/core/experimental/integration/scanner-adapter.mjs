import {planWarp} from '../scanner/document-geometry.mjs';
import {runArtifactJob} from './artifact-job.mjs';
const MiB=1048576;
// Caller retains decoded source raster; charge it conservatively alongside worker copy.
export async function runScanner({data,w,h,corners,mode,confirmed=false,capacityBytes=128*MiB,workerFactory,sink,signal}){
 if(!confirmed)throw Error('Confirm crop before processing');
 if(!(data instanceof Uint8Array||data instanceof Uint8ClampedArray)||data.length!==w*h*4||w*h>4*MiB||!['original','magic-color','grayscale','fine-text','p32'].includes(mode))throw RangeError('Invalid scanner input or 4 MP research limit');
 const p=planWarp(w,h,corners,{channels:4});if(p.width*p.height>4*MiB)throw RangeError('Warp exceeds 4 MP research limit');
 const outputCap=mode==='p32'?2*(Math.ceil(p.width/8)+1)*p.height+65536:p.width*p.height*(mode==='original'||mode==='magic-color'?4:1);
 const outputBudget=outputCap*2,taskBudget=capacityBytes-outputBudget-data.byteLength;
 if(!Number.isSafeInteger(taskBudget)||taskBudget<data.byteLength)throw RangeError('Scanner resource admission exceeded');
 return runArtifactJob({capacity:{memoryBytes:capacityBytes,tempBytes:0,cpuSlots:1,workerSlots:1},taskResources:{memoryBytes:taskBudget+data.byteLength,cpuSlots:1,workerSlots:1},outputResources:{memoryBytes:outputBudget},workerFactory,sink,signal,
  async execute(run,checkSignal){checkSignal.throwIfAborted();const buffer=new Uint8Array(data).buffer;const r=await run({buffer,w,h,corners,mode,budgetBytes:taskBudget},{transfer:[buffer],timeoutMs:120000});
   const expected=mode==='original'||mode==='magic-color'?4:1;
   if(r.width!==p.width||r.height!==p.height||r.channels!==expected||!(r.buffer instanceof ArrayBuffer)||r.buffer.byteLength>outputCap||r.png!==(mode==='p32'))throw Error('Scanner output validation failed');
   const bytes=new Uint8Array(r.buffer);if(r.png){const d=new DataView(r.buffer);if(bytes.length<45||d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a||d.getUint32(16)!==p.width||d.getUint32(20)!==p.height||bytes[24]!==1||bytes[25]!==0||d.getUint32(bytes.length-8)!==0x49454e44)throw Error('Invalid scanner PNG');}
   else if(bytes.length!==p.width*p.height*expected)throw Error('Invalid scanner raster length');
   return {blob:new Blob([bytes],{type:r.png?'image/png':'application/octet-stream'}),metadata:{width:r.width,height:r.height,channels:r.channels,mode,estimatedWorkerBytes:r.estimatedBytes,format:r.png?'png':'raw'}};
  }});
}
