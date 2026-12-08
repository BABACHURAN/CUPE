// Optional browser APIs only; never present heap as total Android RAM.
export function createMemoryMonitor(node){
 const start=performance.now(),samples=[],browserSamples=[];let timer=null,active=false,measuring=false,peak=null,lastMeasure=-Infinity,measureError=null;
 const supported=Boolean(globalThis.crossOriginIsolated&&typeof performance.measureUserAgentSpecificMemory==='function');
 const read=(stage)=>{
  if(!active)return;const heap=performance.memory;
  const used=Number.isFinite(heap?.usedJSHeapSize)?heap.usedJSHeapSize:null;
  const atMs=Math.round(performance.now()-start);if(used!==null)peak=peak===null?used:Math.max(peak,used);
  if(samples.length<1200)samples.push({atMs,stage,pageUsedJSHeapBytes:used,pageTotalJSHeapBytes:heap?.totalJSHeapSize??null,pageHeapLimitBytes:heap?.jsHeapSizeLimit??null});
  node.textContent='Page JS heap: '+(used===null?'unavailable':(used/1048576).toFixed(1)+' MiB')+'\nObserved page heap peak: '+(peak===null?'unavailable':(peak/1048576).toFixed(1)+' MiB')+'\nBrowser-wide estimate: '+(supported?'supported (optional samples)':'unavailable in this context')+'\nAndroid process PSS/RSS: not measured';
 };
 // Measure only on request-compatible contexts, never block compression, no frequent forced GC.
 const browser=async()=>{if(!supported||measuring||!active||performance.now()-lastMeasure<15000)return;measuring=true;lastMeasure=performance.now();try{const r=await performance.measureUserAgentSpecificMemory();if(active&&Number.isFinite(r.bytes))browserSamples.push({atMs:Math.round(performance.now()-start),bytes:r.bytes});}catch(e){measureError=String(e?.name??'unavailable');}finally{measuring=false;}};
 return {start(){active=true;read('baseline');timer=setInterval(()=>read('interval'),500);void browser();},mark(stage){read(stage);},stop(){read('end');active=false;clearInterval(timer);return {sampleIntervalMs:500,samples,peakObservedPageHeapBytes:peak,crossOriginIsolated:Boolean(globalThis.crossOriginIsolated),browserMemorySupported:supported,browserSamples,browserMemoryError:measureError,androidPssBytes:null,note:'Observed page heap samples can miss peaks and exclude workers/native allocations. Optional browser-wide estimate is not OS PSS. Sampling can affect timing.'};}};
}
