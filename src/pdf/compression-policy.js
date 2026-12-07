// Alpha 6 Build 1: policy/orchestration only. No untrusted PDF parsing.
// The adapter and validator are trusted internal components, not user inputs.
export const TARGET_LADDER=Object.freeze([[200,.82],[170,.76],[150,.70],[130,.64],[110,.58],[96,.52],[80,.47],[72,.42],[60,.36]].map(Object.freeze));
const PRESETS=Object.freeze({balanced:Object.freeze([150,.75]),small:Object.freeze([110,.60])});
const MiB=1048576;
function checkBlob(b,label){if(!(b instanceof Blob)||b.size<1)throw new TypeError(label+' must be a nonempty Blob');}
function checkInt(n,min,max,label){if(!Number.isSafeInteger(n)||n<min||n>max)throw new RangeError('Invalid '+label);}
export function planCompression({mode='light',sourceBytes,targetBytes,maxAttempts=9,allowRasterization=false}={}){
 checkInt(sourceBytes,1,Number.MAX_SAFE_INTEGER,'source bytes');checkInt(maxAttempts,1,9,'attempt limit');
 if(!['light','balanced','small','target'].includes(mode))throw new RangeError('Invalid mode');
 if(mode==='target')checkInt(targetBytes,1,Number.MAX_SAFE_INTEGER,'target bytes');
 if(mode==='target'&&sourceBytes<=targetBytes)return [];
 if(mode==='light')return [{kind:'tidy'}];
 if(!allowRasterization)return [];
 const levels=mode==='target'?TARGET_LADDER.slice(0,maxAttempts):[PRESETS[mode]];
 return levels.map(([dpi,quality])=>({kind:'raster',dpi,quality}));
}
// Inspection must come from a future conservative parser. Unknown, encrypted,
// signed, forms, annotations, or other protected semantics stay on original.
function eligible(inspection){
 return inspection?.status==='supported'&&inspection?.encrypted===false&&inspection?.signed===false&&inspection?.hasForms===false&&inspection?.hasAnnotations===false&&inspection?.hasOtherProtectedFeatures===false&&Number.isSafeInteger(inspection?.pageCount)&&inspection.pageCount>=1;
}
export async function compressWithPolicy(source,{
 mode='light',targetBytes,maxAttempts=9,allowRasterization=false,inspection,
 adapters={},validateCandidate,signal=new AbortController().signal,onProgress=()=>{},
 maxSourceBytes=128*MiB,maxCandidateBytes=128*MiB,maxPages=100
}={}){
 checkBlob(source,'Source');checkInt(maxSourceBytes,1,128*MiB,'source budget');checkInt(maxCandidateBytes,1,128*MiB,'candidate budget');checkInt(maxPages,1,100,'page limit');
 signal.throwIfAborted();
 const plan=planCompression({mode,sourceBytes:source.size,targetBytes,maxAttempts,allowRasterization});
 let best=source,selected='original';const attempts=[];
 const finish=reason=>({blob:best,selected,reason,sourceBytes:source.size,outputBytes:best.size,targetMet:mode==='target'?best.size<=targetBytes:null,attempts});
 if(!plan.length)return finish(mode==='target'&&source.size<=targetBytes?'already-under-target':'rasterization-not-authorized');
 if(source.size>maxSourceBytes)return finish('source-budget');
 if(!eligible(inspection)||inspection.pageCount>maxPages)return finish('unsupported-or-unverified-document');
 if(typeof validateCandidate!=='function')return finish('validator-unavailable');
 for(const [i,step] of plan.entries()){
  signal.throwIfAborted();
  const run=adapters[step.kind];
  if(typeof run!=='function'){attempts.push({...step,status:'adapter-unavailable'});continue;}
  const start=performance.now();let candidate;
  try{
   candidate=await run(source,{...step,signal,onProgress:f=>{signal.throwIfAborted();if(!Number.isFinite(f)||f<0||f>1)throw new RangeError('Invalid progress');onProgress({attempt:i+1,total:plan.length,fraction:f});}});
   signal.throwIfAborted();checkBlob(candidate,'Candidate');
   if(candidate.size>maxCandidateBytes||candidate.size>=best.size){attempts.push({...step,status:'not-smaller-or-budget',bytes:candidate.size,ms:performance.now()-start});continue;}
   const verdict=await validateCandidate(candidate,{source,inspection,step,signal});signal.throwIfAborted();
   if(verdict?.ok!==true||verdict?.pageCount!==inspection.pageCount){attempts.push({...step,status:'validation-failed',bytes:candidate.size,ms:performance.now()-start});continue;}
   best=candidate;selected=step.kind;attempts.push({...step,status:'accepted',bytes:candidate.size,ms:performance.now()-start});
   if(mode==='target'&&best.size<=targetBytes)break;
  }catch(error){signal.throwIfAborted();if(error?.name==='AbortError')throw error;attempts.push({...step,status:'failed',ms:performance.now()-start});}
 }
 signal.throwIfAborted();
 return finish(best===source?'original-retained':mode==='target'&&best.size>targetBytes?'target-not-met':'candidate-selected');
}
