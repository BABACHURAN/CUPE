// Research admission policy. Limits are provisional engineering caps, NOT measured free RAM.
// This module performs no I/O. It must run before reading the PDF or starting a worker.
const MiB=1048576;
const profiles=Object.freeze({
 constrained:Object.freeze({sourceBytes:32*MiB,pages:50,imageBytes:8*MiB,retainedBytes:16*MiB,timeoutMs:60000}),
 low:Object.freeze({sourceBytes:64*MiB,pages:100,imageBytes:16*MiB,retainedBytes:32*MiB,timeoutMs:90000}),
 standard:Object.freeze({sourceBytes:128*MiB,pages:100,imageBytes:32*MiB,retainedBytes:64*MiB,timeoutMs:120000})
});
export function selectMemoryProfile({mode='auto',deviceMemoryGiB}={}){
 if(!['auto','low','standard'].includes(mode))throw new RangeError('Invalid memory mode');
 // deviceMemory is a coarse, optional hint, never a measurement of available RAM.
 const known=typeof deviceMemoryGiB==='number'&&Number.isFinite(deviceMemoryGiB)&&deviceMemoryGiB>0;
 const tier=!known||deviceMemoryGiB<4?'constrained':mode==='low'||deviceMemoryGiB<8?'low':'standard';
 return {tier,limits:profiles[tier]};
}
export function admitPdf(source,{mode='auto',deviceMemoryGiB,inspection}={}){
 if(!(source instanceof Blob)||source.size<1)throw new TypeError('Expected nonempty PDF Blob');
 const {tier,limits}=selectMemoryProfile({mode,deviceMemoryGiB});
 const decide=(accepted,reason,stage)=>({accepted,reason,stage,tier,limits,sourceBytes:source.size});
 if(source.size>limits.sourceBytes)return decide(false,'source-budget','before-read');
 // Optional second gate, supplied ONLY by a trusted bounded inspector.
 // Admission at the first stage permits bounded inspection, not arbitrary PDF decoding.
 if(inspection===undefined)return decide(true,'bounded-inspection-only','before-read');
 if(inspection?.status!=='supported'||inspection.encrypted!==false||inspection.signed!==false||
    inspection.hasProtectedFeatures!==false||
    !Number.isSafeInteger(inspection.pages)||inspection.pages<1||
    !Number.isSafeInteger(inspection.maxDecodedImageBytes)||inspection.maxDecodedImageBytes<0)
   return decide(false,'unsupported-or-unverified','after-inspection');
 if(inspection.pages>limits.pages)return decide(false,'page-budget','after-inspection');
 if(inspection.maxDecodedImageBytes>limits.imageBytes)return decide(false,'decoded-image-budget','after-inspection');
 return decide(true,'supported-within-budget','after-inspection');
}
export {profiles as memoryProfiles};
