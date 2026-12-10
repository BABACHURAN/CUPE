import {admit,verifyAssets,MiB} from './engine.mjs';
import {runArtifactJob} from '../integration/artifact-job.mjs';
// Core transaction owns result until worker has terminated. Capacity is an
// admission estimate; no guarantee on WASM/JS/native RSS. Deadline covers worker.
export async function compressPdf({input,mode='balanced',assets,workerFactory,sink,signal,timeoutMs=60000,capacityBytes=256*MiB}={}){
 admit(input,mode);if(typeof workerFactory!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>180000)throw RangeError('Invalid worker or deadline');signal?.throwIfAborted();if(assets)await verifyAssets(assets);signal?.throwIfAborted();
 const outputBudget=input.size*2,taskBudget=160*MiB+input.size*3+12*MiB;if(!Number.isSafeInteger(capacityBytes)||taskBudget+outputBudget>capacityBytes)throw RangeError('PDF admission estimate exceeds capacity');const start=performance.now();
 const r=await runArtifactJob({capacity:{memoryBytes:capacityBytes,tempBytes:0,cpuSlots:1,workerSlots:1},taskResources:{memoryBytes:taskBudget,cpuSlots:1,workerSlots:1},outputResources:{memoryBytes:outputBudget},workerFactory,sink,signal,async execute(run){const value=await run({input,mode,assets},{timeoutMs});const m=value?.report;const b=value?.bytes;if(!m||m.revision!=='pdf-r1'||m.inputBytes!==input.size||m.mode!==mode||!Number.isSafeInteger(m.outputBytes)||m.outputBytes<5||m.outputBytes>input.size||!(b===null||b instanceof ArrayBuffer)||b!==null&&b.byteLength!==m.outputBytes||b===null&&(m.outputBytes!==input.size||m.route!=='original')||b!==null&&(b.byteLength>=input.size||m.route==='original'))throw Error('Invalid worker response');return {blob:b===null?input:new Blob([b],{type:'application/pdf'}),metadata:m};}});
 return {...r,totalMs:performance.now()-start,physicalRamMeasured:false};
}
