// Experimental PNG scanline predictor, PDF /FlateDecode /Predictor 15.
// Raw 8-bit DeviceGray/RGB only. No thresholding, resampling or external codec.
const MiB=1048576;
function checkLayout(raw,{width,height,colors=1}){
 if(!(raw instanceof Blob)||![1,3].includes(colors)||!Number.isSafeInteger(width)||width<1||width>20000||!Number.isSafeInteger(height)||height<1||height>20000)throw Error('unsupported image layout');
 const row=width*colors;
 if(raw.size!==row*height||raw.size>16*MiB)throw Error('image-budget-or-length');
 return {row,colors,height};
}
const score=v=>Math.min(v,256-v);
function rowFilter(row,prev,colors,mode,out,offset){
 // Filter 0=None, 1=Sub, 2=Up. Signed-residual heuristic, deterministic ties.
 let best=mode==='adaptive'?0:mode==='sub'?1:2;
 if(mode==='adaptive'){
  let none=0,sub=0,up=0;
  for(let x=0;x<row.length;x++){const v=row[x];none+=score(v);sub+=score((v-(x>=colors?row[x-colors]:0))&255);up+=score((v-prev[x])&255);}
  if(sub<none){best=1;none=sub;}if(up<none)best=2;
 }
 out[offset]=best;
 for(let x=0;x<row.length;x++)out[offset+1+x]=(row[x]-(best===1?(x>=colors?row[x-colors]:0):best===2?prev[x]:0))&255;
 return best;
}
export async function encodePredictor(raw,{width,height,colors=1,mode='adaptive',maxOutputBytes=16*MiB,signal=new AbortController().signal}={}){
 const layout=checkLayout(raw,{width,height,colors}),row=layout.row;
 if(!['adaptive','sub','up','plain'].includes(mode)||!Number.isSafeInteger(maxOutputBytes)||maxOutputBytes<1||maxOutputBytes>16*MiB)throw Error('invalid codec budget');
 signal.throwIfAborted();
 const rowsPerBlock=Math.max(1,Math.floor(256*1024/(row+1))),filters=[0,0,0];
 let y=0,prev=new Uint8Array(row),explicitReadBytes=0;
 const source=mode==='plain'?raw.stream():new ReadableStream({
  async pull(controller){
   signal.throwIfAborted();
   if(y===height){controller.close();return;}
   const count=Math.min(rowsPerBlock,height-y),data=new Uint8Array(await raw.slice(y*row,(y+count)*row).arrayBuffer());
   explicitReadBytes+=data.length;signal.throwIfAborted();
   const out=new Uint8Array(count*(row+1));
   for(let i=0;i<count;i++){
    const current=data.subarray(i*row,(i+1)*row);
    filters[rowFilter(current,prev,colors,mode,out,i*(row+1))]++;
    prev.set(current);
   }
   y+=count;controller.enqueue(out);
  }
 });
 const reader=source.pipeThrough(new CompressionStream('deflate')).getReader(),parts=[];let size=0;
 try{
  for(;;){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>maxOutputBytes)return null;parts.push(value);}
  signal.throwIfAborted();
  return {blob:new Blob(parts),mode,predictor:mode==='plain'?1:15,filters,explicitReadBytes,decodeParms:mode==='plain'?null:{Predictor:15,Colors:colors,BitsPerComponent:8,Columns:width}};
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
// Streaming independent reconstruction and exact source comparison. No whole-image inflate.
export async function verifyPredictor(raw,encoded,{width,height,colors=1,signal=new AbortController().signal}={}){
 const {row}=checkLayout(raw,{width,height,colors});
 if(!(encoded?.blob instanceof Blob)||encoded.blob.size>16*MiB||![1,15].includes(encoded.predictor))return false;
 const predicted=encoded.predictor===15,record=row+(predicted?1:0),buffer=new Uint8Array(record),prev=new Uint8Array(row);
 const reader=encoded.blob.stream().pipeThrough(new DecompressionStream('deflate')).getReader();
 let filled=0,y=0,block=null,blockStart=0,blockRows=0;
 const rowsPerBlock=Math.max(1,Math.floor(256*1024/row));
 try{
  for(;;){
   signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;
   let at=0;while(at<value.length){
    const n=Math.min(record-filled,value.length-at);buffer.set(value.subarray(at,at+n),filled);filled+=n;at+=n;
    if(filled!==record)continue;if(y>=height)return false;
    const type=predicted?buffer[0]:0;if(type>2)return false;
    const current=buffer.subarray(predicted?1:0);
    for(let x=0;x<row;x++)current[x]=(current[x]+(type===1?(x>=colors?current[x-colors]:0):type===2?prev[x]:0))&255;
    if(!block||y>=blockStart+blockRows){
     blockStart=y;blockRows=Math.min(rowsPerBlock,height-y);
     block=new Uint8Array(await raw.slice(y*row,(y+blockRows)*row).arrayBuffer());signal.throwIfAborted();
    }
    const expected=block.subarray((y-blockStart)*row,(y-blockStart+1)*row);
    if(!current.every((v,i)=>v===expected[i]))return false;
    prev.set(current);y++;filled=0;
   }
  }
  return y===height&&filled===0;
 }catch(e){signal.throwIfAborted();return false;}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
