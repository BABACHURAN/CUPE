import {snapshotImage,planDecode} from '../../src/image/inspect.js';
import {makeFixture} from '../competitive/fixtures.js';
import {createRuntime} from '../../src/core/runtime.js';
import {optimizedPipeline,configs} from '../competitive/build51-runner.js';
import {writePackedPdf} from './writer.js';
import {verifyPackedPdf} from './verify-packed.js';
import './toolbox-pdf-lib.js';
const send=(status,progress)=>self.postMessage({status,progress});
const MiB=1048576,budgetBytes=64*MiB;
async function photoGray(file){
 const meta=await snapshotImage(file);const plan=planDecode(meta.width,meta.height,160*MiB,meta.encodedBytes);
 const bitmap=await createImageBitmap(meta.blob);let c;
 try{
 const w=bitmap.width,h=bitmap.height;if(!((w===meta.width&&h===meta.height)||(w===meta.height&&h===meta.width)))throw Error('Decoded dimensions differ from header');
 planDecode(w,h,160*MiB,meta.encodedBytes);const gray=new Uint8Array(w*h);
 c=new OffscreenCanvas(w,Math.min(64,h));const g=c.getContext('2d',{willReadFrequently:true});if(!g)throw Error('Canvas unavailable');
 for(let y=0;y<h;y+=64){const n=Math.min(64,h-y);g.fillStyle='#fff';g.fillRect(0,0,w,n);g.drawImage(bitmap,0,y,w,n,0,0,w,n);const a=g.getImageData(0,0,w,n).data;for(let i=0;i<w*n;i++){const j=4*i;gray[y*w+i]=(77*a[j]+150*a[j+1]+29*a[j+2]+128)>>8;}}
 return {gray,w,h,estimatedDecodeBytes:plan.estimatedBytes,encodedBytes:meta.encodedBytes,format:meta.format};
 }finally{bitmap.close();if(c)c.width=c.height=1;}
}
async function buildPage(data,i){
 const start=performance.now();let src;
 if(data.mode==='photo')src=await photoGray(data.files[i]);
 else{const [w,h]=data.size.split('x').map(Number);const {pixels}=makeFixture({width:w,height:h,kind:'shadowed',seed:42+i});
 // Unique page-number marker with high-contrast squares, to reveal reordered pages.
 for(let bit=0;bit<7;bit++)for(let y=8;y<24;y++)for(let x=8+bit*20;x<24+bit*20;x++)pixels[y*w+x]=((i+1)>>bit)&1?0:255;
 src={gray:pixels,w,h};}
 const {gray,w,h,...meta}=src,prepared=performance.now();
 const r=await createRuntime({budgetBytes}).run(ctx=>optimizedPipeline(gray,w,h,ctx,{radius:15,k:.2,R:128,budgetBytes,...configs['5.1-P32']}));
 return {png:r.output.blob,w,h,dpi:data.dpi,metrics:{...meta,prepareMs:prepared-start,scanMs:performance.now()-prepared,trackedBytes:r.peakTrackedBytes}};
}
self.onmessage=async({data})=>{try{
 if(!['photo','stress'].includes(data.mode)||![150,200,300].includes(data.dpi))throw Error('Invalid settings');
 const count=data.mode==='photo'?data.files?.length:data.count;
 if(!Number.isInteger(count)||count<1||count>100||(data.mode==='stress'&&(![10,30,50,100].includes(count)||!['1003x129','1500x2000','3072x4080'].includes(data.size))))throw Error('Invalid workload');
 const pages=[],metrics=[];let retained=0;
 const start=performance.now();
 for(let i=0;i<count;i++){send('Preparing and scanning page '+(i+1)+' / '+count,.65*i/count);
 const {metrics:m,...p}=await buildPage(data,i);retained+=p.png.size;if(retained>128*MiB)throw Error('Compressed input budget exceeded');pages.push(p);metrics.push({page:i+1,...m});}
 const scanMs=performance.now()-start,t=performance.now();
 const pdf=await writePackedPdf(pages,{onProgress:p=>send('Writing PDF',.65+.15*p)});
 const blobMs=performance.now()-t,bytes=new Uint8Array(await pdf.arrayBuffer()),materializedMs=performance.now()-t;
 const parity=await verifyPackedPdf(bytes,pages,globalThis.PDFLib,p=>send('Checking page order and packed samples',.8+.2*p));
 const report={revision:'alpha5-build1-validation1',mode:data.mode,fixture:data.mode==='stress'?{size:data.size,count,kind:'shadowed',seeds:'42 + page index',uniqueMarker:true}:null,environment:{userAgent:navigator.userAgent,deviceMemoryGiB:navigator.deviceMemory??null,hardwareConcurrency:navigator.hardwareConcurrency??null},dpi:data.dpi,scanAndPrepareMs:scanMs,pdfBlobMs:blobMs,pdfMaterializedMs:materializedMs,pdfBytes:pdf.size,sourcePngBytes:retained,parity,metrics,complete:true,note:'Verification compares decoded PDF samples against P32 PNG, not original color photo; separate from timings. No physical RAM measurement. Decode budget is an estimate. Visual review of real-photo PDF still required.'};
 self.postMessage({report,pdf});
 }catch(e){self.postMessage({error:String(e?.stack??e)});}};
