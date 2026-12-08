// Bounded selective image extraction. QPDF supports repeated --json-object.
// Estimated decoded bytes guide grouping; actual JSON length remains independently capped.
const MiB=1048576;
export function planExtractionBatches(images,{maxImages=4,maxDecodedBytes=4*MiB}={}){
 if(!Array.isArray(images)||!Number.isSafeInteger(maxImages)||maxImages<1||maxImages>4||!Number.isSafeInteger(maxDecodedBytes)||maxDecodedBytes<1||maxDecodedBytes>8*MiB)throw Error('batch-options');
 const groups=[],seen=new Set();let group=[],size=0;
 const flush=()=>{if(group.length)groups.push(group);group=[];size=0;};
 for(const spec of images){const n=spec.bits===1?Math.ceil(spec.w/8)*spec.h:spec.w*spec.h*spec.c;if(!/^obj:[1-9][0-9]* 0 R$/.test(spec.id)||seen.has(spec.id)||!Number.isSafeInteger(n)||n<1||n>8*MiB)throw Error('batch-image');seen.add(spec.id);
  if(group.length&&(group.length>=maxImages||size+n>maxDecodedBytes))flush();
  group.push(spec);size+=n;
  if(n>maxDecodedBytes)flush();
 }
 flush();return groups;
}
