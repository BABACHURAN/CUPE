import {createRuntime} from "../src/core/runtime.js";
self.onmessage=async ({data})=>{
 try {
 const runtime=createRuntime({budgetBytes:data.budgetBytes});
 const result=await runtime.run(({reserve,reportProgress})=>{
 const release=reserve(data.bytes);
 try{
 const pixels=new Uint8Array(data.bytes);
 let checksum=0;
 for(let pass=0;pass<4;pass++){
 for(let i=0;i<pixels.length;i++){pixels[i]=(i+pass)&255;checksum=(checksum+pixels[i])>>>0;}
 reportProgress((pass+1)/4);
 }
 return checksum;
 }finally{release();}
 },{onProgress:value=>self.postMessage({type:"progress",value})});
 self.postMessage({type:"result",...result});
 }catch(e){self.postMessage({type:"error",message:String(e)});}
};
