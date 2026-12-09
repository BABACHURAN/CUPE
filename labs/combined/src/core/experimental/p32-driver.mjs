// R10 experimental adapter: import the unchanged Alpha 4 P32 path.
import {scan} from '../../../scan-lab/engine.js';
import {planOptimizedBlocks} from '../../../benchmarks/competitive/build51-sauvola.js';
import {createBudget} from './bounded-runtime.mjs';
import {selectExecution} from './execution-policy.mjs';
const MiB=1048576;
function plan(item,policy){
  const {gray,w,h}=item;
  if(!(gray instanceof Uint8Array||gray instanceof Uint8ClampedArray)||!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>16*MiB||gray.length!==w*h)throw new RangeError('Invalid grayscale image or pixel cap');
  const {route}=selectExecution({...policy,units:w*h});
  const scratch=planOptimizedBlocks(w,h,1).trackedBytes;
  const outputCap=2*(Math.ceil(w/8)+1)*h+65536;
  // Conservative explicit estimate, NOT a cap on native codec / JS runtime allocations.
  // Input is read-only; a separate transferable snapshot is charged for workers.
  return {route,scratch,outputCap,estimate:gray.byteLength*(route==='worker'?2:1)+scratch+3*outputCap};
}
export async function runP32Bytes(item,{signal=new AbortController().signal}={}){
  const p=plan(item,{mode:'direct'}),budget=createBudget(p.scratch);
  const opts={radius:item.radius??15,k:item.k??.2,R:item.R??128,budgetBytes:p.scratch};
  try{
    signal.throwIfAborted();
    const result=await scan(item.gray,item.w,item.h,{signal,reserve(n){signal.throwIfAborted();const l=budget.reserve(n);return ()=>l.release();},reportProgress(){signal.throwIfAborted();}},opts,'P32');
    signal.throwIfAborted();
    if(budget.used!==0)throw new Error('P32 lease leak');
    if(result.blob.size>p.outputCap)throw new RangeError('P32 output admission exceeded');
    const bytes=new Uint8Array(await result.blob.arrayBuffer());
    signal.throwIfAborted();return bytes;
  }finally{budget.close();}
}
export function createP32Driver(policy={}){
  const config={...policy};
  return {
    estimate(item){return plan(item,config).estimate;},
    async process(item,ctx){
      const p=plan(item,config);ctx.check();
      if(p.route==='direct')return runP32Bytes(item,{signal:ctx.signal});
      const buffer=new Uint8Array(item.gray).buffer;
      return new Uint8Array(await ctx.worker({buffer,w:item.w,h:item.h,radius:item.radius,k:item.k,R:item.R},{transfer:[buffer],timeoutMs:120000}));
    },
    verify(item,bytes){
      // Structural gate only. Exact decoded-pixel parity is a separate benchmark.
      if(!(bytes instanceof Uint8Array)||bytes.length<45)return false;
      const signature=[137,80,78,71,13,10,26,10];
      if(signature.some((v,i)=>bytes[i]!==v))return false;
      const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      return d.getUint32(8)===13&&d.getUint32(12)===0x49484452&&d.getUint32(16)===item.w&&d.getUint32(20)===item.h&&bytes[24]===1&&bytes[25]===0&&bytes[26]===0&&bytes[27]===0&&bytes[28]===0&&d.getUint32(bytes.length-12)===0&&d.getUint32(bytes.length-8)===0x49454e44;
    }
  };
}
export async function handleP32Request({id,payload},send){
  try{
    const {buffer,...item}=payload;
    const bytes=await runP32Bytes({...item,gray:new Uint8Array(buffer)});
    send({id,ok:true,value:bytes.buffer},[bytes.buffer]);
  }catch(e){send({id,ok:false,error:e.message??String(e)},[]);}
}
