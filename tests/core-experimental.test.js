// Core experimental primitives: first automated tests (audit 13 Dec 2026
// found zero). Tracked bytes only; nothing here measures physical RAM.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createBudget, runBounded} from '../labs/combined/src/core/experimental/bounded-runtime.js';
import {selectExecution} from '../labs/combined/src/core/experimental/execution-policy.js';
import {createBufferPool} from '../labs/combined/src/core/experimental/buffer-pool.js';

test('budget: reserve, peak, release, over-reserve rejected', () => {
  const b = createBudget(1000);
  const a = b.reserve(400), c = b.reserve(300);
  assert.equal(b.used, 700);
  assert.equal(b.peak, 700);
  assert.equal(b.available, 300);
  assert.throws(() => b.reserve(301), /budget exceeded/i);
  a.release();
  assert.equal(b.used, 300);
  a.release(); // idempotent
  assert.equal(b.used, 300);
  c.release();
  assert.equal(b.used, 0);
  assert.equal(b.outstanding, 0);
});

test('budget: close reports leaked leases and rejects new reserves', () => {
  const b = createBudget(100);
  b.reserve(10);
  assert.equal(b.close(), 1);
  assert.equal(b.used, 0);
  assert.throws(() => b.reserve(1), /closed/i);
  assert.throws(() => createBudget(0), RangeError);
});

test('runBounded: respects concurrency and budget, completes all', async () => {
  const budget = createBudget(300);
  let active = 0, maxActive = 0;
  const results = [];
  const summary = await runBounded([1, 2, 3, 4, 5, 6], {
    budget, concurrency: 2, estimate: () => 150,
    run: async (item) => {
      active++; maxActive = Math.max(maxActive, active);
      await new Promise(r => setTimeout(r, 5));
      active--; return item * 10;
    },
    onResult: async (r) => { results.push(r); },
  });
  assert.equal(summary.completed, 6);
  assert.ok(maxActive <= 2, `maxActive=${maxActive}`);
  assert.ok(summary.peakTrackedBytes <= 300);
  assert.deepEqual(results.sort((x, y) => x - y), [10, 20, 30, 40, 50, 60]);
  assert.equal(budget.used, 0);
});

test('runBounded: task larger than budget rejected, failure propagates', async () => {
  await assert.rejects(
    runBounded([1], {budget: createBudget(10), estimate: () => 11, run: async () => 1}),
    /exceeds budget/i,
  );
  await assert.rejects(
    runBounded([1, 2], {
      budget: createBudget(100), estimate: () => 10,
      run: async (i) => { if (i === 2) throw new Error('boom'); return i; },
    }),
    /boom/,
  );
});

test('execution policy: interactive goes to worker, small batch direct', () => {
  assert.equal(selectExecution({units: 10}).route, 'worker');
  assert.equal(selectExecution({units: 10, interactive: false}).route, 'direct');
  assert.equal(selectExecution({units: 10_000_000, interactive: false}).route, 'worker');
  assert.equal(selectExecution({units: 10, mode: 'direct'}).route, 'direct');
  assert.throws(() => selectExecution({units: 10, workerAvailable: false}), /requires a worker/i);
  assert.throws(() => selectExecution({units: 0}), RangeError);
});

test('buffer pool: reuse zeroes contents and holds budget lease', () => {
  const budget = createBudget(1024 * 1024);
  const pool = createBufferPool({budget});
  const a = pool.acquire(1000);
  a.view.fill(7);
  assert.ok(budget.used >= 1024);
  a.release();
  const b = pool.acquire(1000);
  assert.equal(pool.stats().hits, 1);
  assert.ok(b.view.every(v => v === 0), 'reused buffer must be zeroed');
  b.release();
  assert.equal(pool.close(), 0);
  assert.equal(budget.used, 0);
  assert.throws(() => pool.acquire(10), /closed/i);
});
