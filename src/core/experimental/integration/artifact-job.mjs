import {createUnifiedCore} from '../unified-core.mjs';
import {createWorkerPool} from '../worker-pool.mjs';
// One job, one worker pool. Output stays in a separately reserved transaction
// until publication. Sink must be transactional, retry-safe and not retain failed output.
export async function runArtifactJob({capacity,taskResources,outputResources,workerFactory,execute,sink,signal}){
 if(!sink||['stage','commit','rollback'].some(k=>typeof sink[k]!=='function')||typeof execute!=='function')throw TypeError('Transactional artifact sink required');
 const core=createUnifiedCore({capacity,maxActive:1,boundedStrategy:'fixed-lanes'});
 const pool=createWorkerPool({size:1,factory:workerFactory});let result,report,primary,failed=false;
 try{report=await core.runBatch({items:[0],policy:{mode:'bounded',interactive:true},resources:taskResources,signal,
  driver:{execution:'worker',async run(_,ctx){result=await execute((payload,opts={})=>pool.run(payload,{...opts,signal:ctx.signal}),ctx.signal);if(!(result?.blob instanceof Blob)||result.blob.size>outputResources.memoryBytes)throw RangeError('Artifact output budget exceeded');return result.blob.size;},cleanup:()=>pool.close()},
  transaction:{resources:outputResources,async stage(){await sink.stage(result.blob,result.metadata);},async commit(){await sink.commit();},async rollback(){result=null;await sink.rollback();}}});
  return {metadata:result.metadata,bytes:result.blob.size,core:report,workers:pool.stats()};
 }catch(e){failed=true;primary=e;throw e;}
 finally{result=null;try{await core.close();await pool.close();}catch(e){throw new AggregateError(failed?[primary,e]:[e],'Artifact cleanup failed');}}
}
