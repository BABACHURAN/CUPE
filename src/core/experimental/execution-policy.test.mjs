import test from 'node:test';
import assert from 'node:assert/strict';
import {selectExecution} from './execution-policy.mjs';
test('conservative direct/worker routing',()=>{
 for(const [opts,route] of [[{units:100,interactive:false},'direct'],[{units:262144,interactive:false},'direct'],[{units:262145,interactive:false},'worker'],[{units:1},'worker'],[{units:1,workerAvailable:false,interactive:false},'direct'],[{units:1,workerAvailable:false,mode:'direct'},'direct'],[{units:1,mode:'worker'},'worker']])assert.equal(selectExecution(opts).route,route);
 for(const opts of [{units:0},{units:NaN},{units:1,workerAvailable:false},{units:1,workerAvailable:false,mode:'worker'},{units:1,mode:'bogus'}])assert.throws(()=>selectExecution(opts));
});
