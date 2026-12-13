// Temp store (memory backend) tests: quota, roundtrip, cleanup accounting.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createBudget} from '../labs/combined/src/core/experimental/bounded-runtime.js';
import {createTempStore, memoryBackend} from '../labs/combined/src/core/experimental/temp-store.js';

async function* chunks(...parts) { for (const p of parts) yield p; }

test('temp store: put/read roundtrip with budget accounting', async () => {
  const budget = createBudget(1024 * 1024);
  const store = createTempStore({budget, backend: memoryBackend(), chunkBytes: 4});
  const size = await store.put('a.bin', chunks(new Uint8Array([1, 2, 3]), new Uint8Array([4, 5, 6, 7, 8].slice(0, 4)), new Uint8Array([9])));
  assert.equal(size, 8);
  assert.equal(store.stats().bytes, 8);
  assert.ok(budget.used >= 8, 'retained memory must hold leases');
  const got = [];
  await store.read('a.bin', async c => got.push(...c));
  assert.deepEqual(got, [1, 2, 3, 4, 5, 6, 7, 9]);
  assert.equal(await store.remove('a.bin'), true);
  assert.equal(store.stats().bytes, 0);
  assert.equal(budget.used, 0);
  await store.close();
});

test('temp store: quota, duplicate and bad name rejected', async () => {
  const budget = createBudget(1024 * 1024);
  const store = createTempStore({budget, backend: memoryBackend(), maxBytes: 10, chunkBytes: 16});
  await store.put('x', chunks(new Uint8Array(8)));
  await assert.rejects(store.put('x', chunks(new Uint8Array(1))), /duplicate/i);
  await assert.rejects(store.put('y', chunks(new Uint8Array(8))), /quota/i);
  await assert.rejects(store.put('../evil', chunks(new Uint8Array(1))), /invalid temporary name/i);
  await assert.rejects(store.read('nope', async () => {}), /unknown/i);
  await store.close();
  assert.equal(budget.used, 0);
});
