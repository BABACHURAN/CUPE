import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../labs/combined/src/core/index.js';

test('core entry point exports the documented primitives', () => {
  for (const name of ['createBudget','runBounded','createTempStore','memoryBackend','opfsBackend','createCandidateVault','deliverOutput','allocateOwned','createWorkerPool','createBufferPool','selectExecution']) {
    assert.equal(typeof core[name], 'function', name);
  }
  assert.match(core.CORE_API_VERSION, /experimental/);
});
