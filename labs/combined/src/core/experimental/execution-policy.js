// R9 experimental policy. The threshold is provisional, not a measured speed crossover.
// Interactive jobs require isolation unless the caller explicitly opts into direct execution.
export function selectExecution({units,interactive=true,workerAvailable=true,mode="auto",directLimit=262144}={}){
  if(!Number.isSafeInteger(units)||units<1||!Number.isSafeInteger(directLimit)||directLimit<0||!["auto","direct","worker"].includes(mode))throw new RangeError("Invalid execution policy");
  if(mode==="worker"&&!workerAvailable)throw new Error("Worker unavailable");
  if(mode!=="auto")return {route:mode,reason:"explicit"};
  if(interactive){if(!workerAvailable)throw new Error("Interactive execution requires a worker or explicit direct opt-in");return {route:"worker",reason:"protect-interactive-thread"};}
  if(!workerAvailable||units<=directLimit)return {route:"direct",reason:workerAvailable?"small-workload":"worker-unavailable"};
  return {route:"worker",reason:"large-workload-isolation"};
}
