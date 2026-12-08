import {test} from 'node:test';import assert from 'node:assert/strict';import {planExtractionBatches} from '../src/pdf/v5/extraction-plan.js';
const image=(i,w=1024,h=1024,c=1)=>({id:'obj:'+i+' 0 R',w,h,c});
test('bounded grouping preserves order, large images alone',()=>{const imgs=[image(1),image(2),image(3,2048,2048,2),image(4),image(5),image(6),image(7),image(8)];assert.deepEqual(planExtractionBatches(imgs).map(g=>g.map(x=>x.id)),[[imgs[0].id,imgs[1].id],[imgs[2].id],[imgs[3].id,imgs[4].id,imgs[5].id,imgs[6].id],[imgs[7].id]]);});
test('duplicate and oversized reject',()=>{assert.throws(()=>planExtractionBatches([image(1),image(1)]));assert.throws(()=>planExtractionBatches([image(1,4096,4096)]));});
