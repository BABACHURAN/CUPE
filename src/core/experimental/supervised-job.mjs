import {spawn} from 'node:child_process';
import {mkdtemp,rm,readdir,readFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// R7 Node-only containment for trusted job entrypoints. One isolated directory
// per child. The child must put every temporary file inside it and must not
// spawn detached subprocesses. Parent death / OS crash recovery is not covered.
export async function superviseJob({script,args=[],parent=tmpdir(),signal,timeoutMs=30000}={}){
  if(typeof script!=='string'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>2147483647)throw new TypeError('Invalid supervised job');
  signal?.throwIfAborted();
  const scope=await mkdtemp(join(parent,'cupe-supervised-'));
  let child,timer,abort,stopReason,exit,spawnError,result,primary,failed=false;
  try{
    signal?.throwIfAborted();
    child=spawn(process.execPath,[script,scope,...args],{stdio:'ignore'});
    const stop=reason=>{if(!stopReason){stopReason=reason;child.kill('SIGKILL');}};
    exit=await new Promise(resolve=>{
      child.once('error',e=>{spawnError=e;});
      child.once('close',(code,signal)=>resolve({code,signal}));
      abort=()=>stop('cancelled');signal?.addEventListener('abort',abort,{once:true});
      timer=setTimeout(()=>stop('timeout'),timeoutMs);
      if(signal?.aborted)abort();
    });
    clearTimeout(timer);signal?.removeEventListener('abort',abort);
    if(spawnError)throw spawnError;
    const entries=await readdir(scope);
    const status=stopReason??(exit.code===0?'complete':'crashed');
    let report=null;
    if(status==='complete'){
      const path=join(scope,'result.json');if((await stat(path)).size>65536)throw Error('Oversized child report');
      report=JSON.parse(await readFile(path,'utf8'));
    }
    result={status,exit,scope,entriesBeforeCleanup:entries,report};
  }catch(e){failed=true;primary=e;}
  finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  // Never remove a directory while a known child could still write to it.
  if(child&&!exit)throw new AggregateError(failed?[primary]:[],'Child exit unconfirmed; scope retained: '+scope);
  try{await rm(scope,{recursive:true,force:true});}catch(e){throw new AggregateError(failed?[primary,e]:[e],'Scope cleanup failed: '+scope);}
  if(failed)throw primary;
  return {...result,cleaned:true};
}
