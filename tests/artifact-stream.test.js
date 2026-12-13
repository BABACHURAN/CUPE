// Candidate vault + deliverOutput tests: only verified, strictly smaller
// candidates win; unverified output never reaches the sink as success.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createBudget} from '../labs/combined/src/core/experimental/bounded-runtime.js';
import {createTempStore, memoryBackend} from '../labs/combined/src/core/experimental/temp-store.js';
import {createCandidateVault, deliverOutput, allocateOwned} from '../labs/combined/src/core/experimental/artifact-stream.js';

async function* src(bytes) { yield new Uint8Array(bytes); }
function vault() {
  const budget = createBudget(1024 * 1024);
  const store = createTempStore({budget, backend: memoryBackend(), chunkBytes: 1024});
  return {budget, vault: createCandidateVault({store})};
}

test('vault: smallest verified candidate wins, equal keeps first', async () => {
  const {vault: v} = vault();
  assert.equal(await v.offer(src([1, 2, 3, 4, 5]), {verify: async () => true, label: 'a'}), true);
  assert.equal(await v.offer(src([1, 2, 3]), {verify: async () => true, label: 'b'}), true);
  assert.equal(await v.offer(src([9, 9, 9]), {verify: async () => true, label: 'c'}), false);
  assert.equal(await v.offer(src([1]), {verify: async () => false, label: 'bad'}), false);
  assert.deepEqual(v.best(), {size: 3, label: 'b'});
  const got = [];
  await v.read(async c => got.push(...c));
  assert.deepEqual(got, [1, 2, 3]);
  await v.close();
});

test('vault: read with no candidate rejects', async () => {
  const {vault: v} = vault();
  await assert.rejects(v.read(async () => {}), /no verified candidate/i);
  await v.close();
});

test('deliverOutput: verifier failure rejects, limit enforced', async () => {
  const okVerifier = {update: async () => {}, finish: async () => true};
  const badVerifier = {update: async () => {}, finish: async () => false};
  const got = [];
  const n = await deliverOutput({source: src([1, 2, 3]), limit: 10, chunkBytes: 8, verifier: okVerifier, sink: async c => got.push(...c)});
  assert.equal(n, 3);
  assert.deepEqual(got, [1, 2, 3]);
  await assert.rejects(
    deliverOutput({source: src([1]), limit: 10, chunkBytes: 8, verifier: badVerifier, sink: async () => {}}),
    /verification failed/i,
  );
  await assert.rejects(
    deliverOutput({source: src([1, 2, 3]), limit: 2, chunkBytes: 8, verifier: okVerifier, sink: async () => {}}),
    /limit exceeded/i,
  );
});

test('allocateOwned: released view throws, budget returned', () => {
  const budget = createBudget(100);
  const owned = allocateOwned(budget, 40);
  owned.view[0] = 5;
  assert.equal(budget.used, 40);
  owned.release();
  assert.equal(budget.used, 0);
  assert.throws(() => owned.view, /released/i);
});
