import {mkdtemp,open,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
export async function diskBackend({parent=tmpdir()}={}){
  const dir=await mkdtemp(join(parent,'cupe-job-'));
  return {mode:'node-disk',retainsMemory:false,dir,
    async open(n){const h=await open(join(dir,n),'wx');let closed=false;const close=async()=>{if(!closed){await h.close();closed=true;}};return {async write(c){let at=0;while(at<c.length){const {bytesWritten}=await h.write(c,at,c.length-at);if(!bytesWritten)throw Error('Short write');at+=bytesWritten;}},close,abort:close};},
    async read(n,offset,len){const h=await open(join(dir,n),'r');try{const out=new Uint8Array(len);let at=0;while(at<len){const {bytesRead}=await h.read(out,at,len-at,offset+at);if(!bytesRead)break;at+=bytesRead;}return out.subarray(0,at);}finally{await h.close();}},
    async remove(n){await rm(join(dir,n),{force:true});},async close(){await rm(dir,{recursive:true,force:true});}
  };
}
