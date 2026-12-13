// Worker pool tests with a fake in-process worker (protocol {id,payload}).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkerPool} from '../labs/combined/src/core/experimental/worker-pool.js';

function fakeFactory(handler) {
  let spawned = 0;
  const factory = () => {
    spawned++;
    const listeners = {};
    return {
      addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
      removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter(f => f !== fn); },
      postMessage({id, payload}) {
        queueMicrotask(() => {
          let msg;
          try { msg = {id, ok: true, value: handler(payload)}; }
          catch (e) { msg = {id, ok: false, error: e.message}; }
          for (const fn of listeners.message || []) fn({data: msg});
        });
      },
      async terminate() {},
    };
  };
  factory.spawned = () => spawned;
  return factory;
}

test('pool: run, reuse same worker, stats', async () => {
  const factory = fakeFactory(x => x * 2);
  const pool = createWorkerPool({size: 1, factory});
  assert.equal(await pool.run(21), 42);
  assert.equal(await pool.run(2), 4);
  assert.equal(factory.spawned(), 1, 'worker should be reused');
  assert.equal(pool.stats().completed, 2);
  await pool.close();
  await assert.rejects(pool.run(1), /closed/i);
});

test('pool: busy slot rejects instead of queueing', async () => {
  const factory = fakeFactory(x => x);
  const pool = createWorkerPool({size: 1, factory});
  const first = pool.run(1);
  await assert.rejects(pool.run(2), /busy/i);
  assert.equal(await first, 1);
  await pool.close();
});

test('pool: worker error retires worker, next run respawns', async () => {
  const factory = fakeFactory(x => { if (x === 'bad') throw new Error('nope'); return x; });
  const pool = createWorkerPool({size: 1, factory});
  await assert.rejects(pool.run('bad'), /nope/);
  assert.equal(await pool.run('ok'), 'ok');
  assert.equal(factory.spawned(), 2);
  await pool.close();
});
