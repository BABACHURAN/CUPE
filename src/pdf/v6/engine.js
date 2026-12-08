// V6.0 candidate integration: only validated V5.4 and V5.6–5.9 canonical routes.
// General monochrome extensions are deliberately excluded until independent CI passes.
import {compressLargeResearch} from '../v5/large-research.js';
import {compressGeneral} from './general.js';
export {preparePinnedEngine} from './assets.js';
const MiB=1048576;
export async function probeCanonical(file){
 if(!(file instanceof Blob)||file.size<100||file.size>1100*MiB)return false;
 const head=new Uint8Array(await file.slice(0,15).arrayBuffer()),expected=[37,80,68,70,45,49,46,52,10,37,226,227,207,211,10];if(head.length!==expected.length||!head.every((v,i)=>v===expected[i]))return false;
 const start=Math.max(0,file.size-131072),tail=new TextDecoder('latin1').decode(await file.slice(start).arrayBuffer()),m=/startxref\n([0-9]+)\n%%EOF\n$/.exec(tail);if(!m)return false;const x=Number(m[1]);if(!Number.isSafeInteger(x)||x<start||x>=file.size)return false;
 const h=/^xref\n0 ([0-9]+)\n0000000000 65535 f \n/.exec(tail.slice(x-start));if(!h)return false;const n=Number(h[1]);return n>=6&&n<=3003&&(n-3)%3===0&&tail.includes(' /Root 1 0 R >>\nstartxref\n');
}
export async function compressUnified(file,{profile='exact',route='auto',allowLarge=false,deviceMemory=Number(globalThis.navigator?.deviceMemory)||null,assets=null,workers={},signal=new AbortController().signal,onProgress=()=>{}}={}){
 if(!(file instanceof Blob)||!file.size||!['exact','guarded','adaptive'].includes(profile)||!['auto','canonical','general'].includes(route))throw Error('unified-input');
 const start=performance.now();signal.throwIfAborted();const retained=(reason,extra={})=>({blob:file,release:async()=>true,report:{revision:'alpha6-v60-r1',route:'retained',profile,status:'complete',selected:'original',reason,sourceBytes:file.size,outputBytes:file.size,wallMs:performance.now()-start,...extra}});
 let prior=null;const candidate=route!=='general'&&await probeCanonical(file);
 if(candidate){if(file.size>48*MiB&&!allowLarge)return retained('large-opt-in-required');
  onProgress({stage:'Canonical OPFS route'});const r=await compressLargeResearch(file,{mode:profile==='adaptive'?'all':'exact',workerUrl:workers.canonical,signal,onProgress:({page,total})=>onProgress({stage:'Canonical scan',page,total}),onStage:e=>onProgress({stage:e.stage,page:e.page,total:e.total})});
  const {blob,release,...stats}=r;prior=stats;
  if(r.selected!=='original')return {blob,release,report:{revision:'alpha6-v60-r1',route:'canonical',profile,status:'complete',...stats,wallMs:performance.now()-start,quality:'native and structure checks; independent user-file renderer not run'}};
  await release();if(route==='canonical'||!assets||file.size>48*MiB)return retained(r.reason,{canonical:stats});
 }else if(route==='canonical')return retained('unsupported-canonical');
 const result=await compressGeneral(file,{assets,workers,profile,deviceMemory,allowLarge,signal,onProgress});
 result.report.revision='alpha6-v60-r1';result.report.wallMs=performance.now()-start;if(prior)result.report.canonicalFallback=prior;
 return result;
}
