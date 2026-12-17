# CUPE Core API (experimental)

CUPE is a processing engine and API, not a product. Labs are demos and
validation surfaces; the Core is the reusable foundation modules run on.
This document describes the experimental Core primitives as they exist in
`labs/combined/src/core/experimental/`. The API is **not stable** and not
yet one integrated runtime: modules adopt primitives piecemeal. The Build 7 PDF worker now
reserves its transport bytes (whole-buffer or range-LRU cache, plus sink)
through a Core budget and reports `coreBudget` in every job report;
deeper integration (temp store, candidate vault) is still pending.

Tracked bytes are accounting, not physical RAM. `navigator.deviceMemory`
is a hint, never a RAM measurement.

## Primitives

### Budget — `bounded-runtime.js`
```js
import {createBudget, runBounded} from '.../bounded-runtime.js';
const budget = createBudget(64 * 1024 * 1024);
const lease = budget.reserve(bytes); // throws over capacity
lease.release();
budget.used; budget.peak;
budget.close(); // throws if leases leak
```
`runBounded(items, {budget, concurrency, estimate, run, onResult, signal})`
runs items with bounded concurrency and per-item budget reservation.

### Temp store — `temp-store.js`
```js
import {createTempStore, memoryBackend, opfsBackend} from '.../temp-store.js';
const store = createTempStore({budget, backend: memoryBackend()});
await store.put(name, source, {signal});      // quota/duplicate/name checked
await store.read(name, sink, {signal});
await store.remove(name); await store.close(); // budget returns to zero
```
OPFS backend stages files on disk instead of memory.

### Candidate vault + output delivery — `artifact-stream.js`
Only independently verified candidates are eligible; the smallest verified
candidate wins, equal size keeps the first.
```js
import {createCandidateVault, deliverOutput, allocateOwned} from '.../artifact-stream.js';
const vault = createCandidateVault({store});
await vault.offer(source, {verify, signal, label});
vault.best(); await vault.read(sink); await vault.close();
```
`deliverOutput({source, limit, chunkBytes, verifier, store, name, sink})`
enforces the byte limit and rejects when verification fails — unverified
output is never reported as success.

### Worker pool — `worker-pool.js`
Fixed slots, lazy workers, no hidden queue (busy slot rejects; use
`runBounded` for admission). Protocol: request `{id, payload}`, reply
`{id, ok, value}` or `{id, ok: false, error}`. Worker errors retire the
worker; the next run respawns.

### Buffer pool — `buffer-pool.js`
Budget-accounted reusable buffers; released buffers are zeroed before reuse.

### Execution policy — `execution-policy.js`
`selectExecution({units, interactive, workerAvailable, mode, directLimit})`
routes small work direct and large work to a worker.

### Pipeline runtime / P32 driver — experimental, unused
`pipeline-runtime.js`, `createP32Driver` and `handleP32Request` currently
have no importers. They are design experiments, not supported API.

## Tests
Automated tests cover budget/scheduler, buffer pool, temp store, candidate
vault, worker pool and execution policy (`tests/core-experimental.test.js`,
`tests/temp-store.test.js`, `tests/artifact-stream.test.js`,
`tests/worker-pool.test.js`). Synthetic tests are not Android validation.

## Rules for modules
- Reserve memory through a budget; never silently exceed it.
- Verify output before retaining or delivering it.
- Never silently reduce quality; lossy modes are explicit user choices.
- Support cancellation and cleanup; leaked leases are errors.
- Report measured numbers only; label estimates as estimates.
