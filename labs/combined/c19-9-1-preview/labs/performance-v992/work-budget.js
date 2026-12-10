// C19.9.2: bounded extra image work. Heuristics, not guaranteed time or savings.
const limits={fast:{maxImages:8,imageMs:3000,probe:4,minRate:0.04},balanced:{maxImages:24,imageMs:8000,probe:8,minRate:0.025},maximum:{maxImages:64,imageMs:18000,probe:8,minRate:0.01}};
export function selectImageWork(admitted,{mode='fast',lossless=true,validatedReference=false}={}){
 const limit=limits[mode];if(!limit)throw Error('unknown-work-mode');
 const excluded=[],ranked=[];
 for(const s of admitted){
  const fax=s.filter==='/CCITTFaxDecode',dct=s.filter==='/DCTDecode';
  if(lossless&&dct){excluded.push({id:s.id,reason:'lossless-jpeg-preserved'});continue;}
  if(lossless&&validatedReference&&mode==='fast'&&fax){excluded.push({id:s.id,reason:'fast-already-fax-compressed'});continue;}
  const n=typeof s.dict?.['/Length']==='number'&&s.dict['/Length']>0?s.dict['/Length']:0;
  const weight=s.filter===null?0.8:s.filter==='/FlateDecode'?0.25:dct?0.35:s.ascii85?0.18:0.06;
  const score=weight*(n||s.decodedBytes*0.25)/Math.max(1,s.decodedBytes);
  ranked.push({s,score});
 }
 ranked.sort((a,b)=>b.score-a.score||a.s.id.localeCompare(b.s.id));
 const images=ranked.slice(0,limit.maxImages).map(x=>x.s);
 for(const {s} of ranked.slice(limit.maxImages))excluded.push({id:s.id,reason:'mode-image-budget'});
 return {images,excluded,limits:{...limit},policy:'c19-9-2-work-budget-v1'};
}
export async function runBudgetedBatches({batches,limits,runBatch,signal,clock=()=>performance.now(),onProgress=()=>{}}){
 const start=clock(),deadline=start+limits.imageMs;
 const remaining=()=>Math.max(0,Math.floor(deadline-clock()));
 const out={processedCount:0,acceptedCount:0,peakBatchDecodedBytes:0,persistedBytes:0,decisions:[],runtimeSkipped:[],batchesCompleted:0,batchesTotal:batches.length,sourceBytesSampled:0,streamBytesSaved:0,stopReason:'all-selected-batches-complete'};
 for(const batch of batches){
  signal.throwIfAborted();
  if(remaining()<1){out.stopReason='image-time-budget';break;}
  onProgress({...out,remainingMs:remaining()});
  let r;
  try{r=await runBatch(batch,remaining);}catch(e){signal.throwIfAborted();out.stopReason=remaining()<1?'image-time-budget':'batch-error';out.batchError=String(e?.message??e).slice(0,150);break;}
  out.batchesCompleted++;
  for(const k of ['processedCount','acceptedCount','persistedBytes'])out[k]+=r[k]??0;
  out.peakBatchDecodedBytes=Math.max(out.peakBatchDecodedBytes,r.peakBatchDecodedBytes??0);
  out.decisions.push(...r.decisions);out.runtimeSkipped.push(...r.runtimeSkipped);
  const rejected=new Set(r.runtimeSkipped.map(x=>x.id));
  for(const d of r.decisions){if(!rejected.has(d.id)&&Number.isFinite(d.sourceBytes)&&d.sourceBytes>0){out.sourceBytesSampled+=d.sourceBytes;if(d.selected!=='original'&&Number.isFinite(d.outputBytes))out.streamBytesSaved+=Math.max(0,d.sourceBytes-d.outputBytes);}}
  if(remaining()<1&&(out.batchesCompleted<batches.length||r.runtimeSkipped.some(x=>x.reason==='Worker timeout'||x.reason==='image-work-budget'))){out.stopReason='image-time-budget';break;}
  if(out.batchesCompleted<batches.length&&out.processedCount>=limits.probe&&out.streamBytesSaved<Math.max(1024,limits.minRate*out.sourceBytesSampled)){out.stopReason='low-observed-stream-savings';break;}
 }
 out.elapsedImageMs=clock()-start;out.remainingMs=remaining();return out;
}
