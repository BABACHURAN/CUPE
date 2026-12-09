export function normalize(r){
 const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
 const num=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0?x:null;
 const str=x=>typeof x==="string"?x.slice(0,500):"";
 const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/i.test(x)?x.toLowerCase():null;
 if(!obj(r))throw Error("Expected report object");
 if(r.schema==="cupe-benchmark-export-v1")throw Error("Import bundle through bundle reader");
 const device=r.environment??r.device??{};
 const common={status:str(r.status)||"unknown",engine:str(r.revision??r.version??r.engine),mode:"",sourceName:str(r.input?.name??r.sourceName??r.source?.name),sourceHash:hash(r.source?.sha256??r.sourceSha256??r.input?.sha256),inputBytes:null,outputBytes:num(r.outputBytes),elapsedMs:null,timeKind:null,heapBytes:null,estimatedBytes:null,pssBytes:null,device:{ram:num(device.deviceMemoryGiB),cores:num(device.logicalCores??device.hardwareConcurrency),ua:str(device.ua??device.userAgent)},passes:null,total:null,quality:str(r.quality)||"not reported",config:null};
 if(obj(r.source)&&num(r.source.bytes)!==null&&typeof r.revision==="string"){
  return {...common,kind:"pdf",mode:[r.route,r.profile,r.jpegProfile,r.retention].filter(Boolean).map(str).join(" / "),inputBytes:num(r.source.bytes),elapsedMs:num(r.wallMs),timeKind:"wall",heapBytes:num(r.memory?.peakObservedPageHeapBytes),pssBytes:num(r.memory?.androidPssBytes),config:{profile:str(r.profile),jpegProfile:str(r.jpegProfile)||null,allowGrayscale:typeof r.allowGrayscale==="boolean"?r.allowGrayscale:null},pages:num(r.source.inventory?.pageCount),cleanupMs:num(r.wallThroughCleanupMs),selected:str(r.selected)};
 }
 if(["R15","R16"].includes(r.engine)&&obj(r.input)&&num(r.elapsedThroughWorkerMs)!==null){
  return {...common,kind:"scanner",mode:str(r.mode),inputBytes:num(r.input.bytes),elapsedMs:num(r.elapsedThroughWorkerMs),timeKind:"through-worker",estimatedBytes:num(r.estimatedBytes),config:{mode:str(r.mode),width:num(r.input.width),height:num(r.input.height),corners:Array.isArray(r.input.corners)?r.input.corners:null},width:num(r.width),height:num(r.height)};
 }
 if(typeof r.version==="string"&&r.version.startsWith("Core C18")&&Array.isArray(r.rows)&&num(r.artifactBytes)!==null&&["memory","opfs"].includes(r.backend)){
  return {...common,kind:"core",mode:r.backend,status:r.cancelled?"cancelled":r.rows.length===7&&r.rows.every(x=>x?.result==="PASS")?"complete":"incomplete",inputBytes:num(r.artifactBytes),outputBytes:null,passes:r.rows.filter(x=>x?.result==="PASS").length,total:r.rows.length,elapsedMs:null,config:{artifactBytes:r.artifactBytes}};
 }
 if(r.evidenceType==="session-summary"&&num(r.sourceBytes)!==null){
  return {...common,kind:"pdf-summary",mode:[r.route,r.profile,r.jpegProfile,r.retention].filter(Boolean).map(str).join(" / "),inputBytes:num(r.sourceBytes),elapsedMs:num(r.wallMs),timeKind:"wall",cleanupMs:num(r.wallThroughCleanupMs),config:{profile:str(r.profile),jpegProfile:str(r.jpegProfile)||null,allowGrayscale:null},selected:str(r.selected)};
 }
 throw Error("Unsupported report schema. Import current PDF, R15/R16 scanner or C18 Core API JSON.");
}

export function unpack(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Expected a JSON object");
 if(raw.schema==="cupe-benchmark-export-v1"){
  if(!Array.isArray(raw.reports)||raw.reports.length>200)throw Error("Invalid export bundle");
  return raw.reports;
 }
 if(raw.lab==="real-pdf-v5107-general"&&Array.isArray(raw.runs)){
  if(raw.runs.length>100)throw Error("Session exceeds 100 runs");
  return raw.runs.map(r=>({...r,revision:raw.revision,device:raw.device,evidenceType:"session-summary"}));
 }
 return [raw];
}

export function compare(a,b,sameDevice=false){
 const reasons=[];
 if(a.kind!==b.kind||!["pdf","scanner","core"].includes(a.kind))reasons.push("Different or summary-only evidence");
 if(a.status!=="complete"||b.status!=="complete")reasons.push("Run incomplete");
 if(a.kind==="pdf"||a.kind==="scanner"){
  if(!a.sourceHash||a.sourceHash!==b.sourceHash)reasons.push("Exact source hash missing or different");
  if(a.inputBytes===null||a.inputBytes!==b.inputBytes)reasons.push("Input size missing or different");
  if(JSON.stringify(a.config)!==JSON.stringify(b.config))reasons.push("Settings differ or unknown");
  if(a.kind==="pdf"&&(!a.config?.profile||!b.config?.profile))reasons.push("PDF profile not recorded");
  if(a.kind==="pdf"&&(a.config?.jpegProfile===null||a.config?.allowGrayscale===null||b.config?.jpegProfile===null||b.config?.allowGrayscale===null))reasons.push("Legacy JPEG or grayscale settings not recorded");
 }
 if(a.kind==="core"&&JSON.stringify(a.config)!==JSON.stringify(b.config))reasons.push("Artifact sizes differ");
 if(!sameDevice)reasons.push("Same physical device and test conditions not confirmed");
 if(a.device.ram!==null&&b.device.ram!==null&&a.device.ram!==b.device.ram||a.device.cores!==null&&b.device.cores!==null&&a.device.cores!==b.device.cores||a.device.ua&&b.device.ua&&a.device.ua!==b.device.ua)reasons.push("Device hints differ");
 if(a.timeKind!==b.timeKind)reasons.push("Timing definitions differ");
 return {matched:reasons.length===0,reasons};
}
