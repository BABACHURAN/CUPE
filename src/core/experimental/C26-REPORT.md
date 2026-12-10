# C26 — Unified Core API (research checkpoint)

Predecessor: C25 `3d3275388e94d07209d60e764f3aeca4bb661c6a`. Adds an opt-in facade; existing PDF, scanner, browser labs, main and Toolbox are not modified.

## Contract and route selection
- `createUnifiedCore({capacity,maxActive,maxPending,maxBypass})` exposes `runBatch`, `close`, `stats`. One synchronous-iterable batch at a time. Each driver provides `run(item,ctx)` and retry-safe `cleanup(item,ctx)`; the latter must also accept partially initialized or never-started admitted jobs. Only scalar metadata is returned by tasks, through `onResult` after successful cleanup. Outputs must be written by trusted adapters; the facade does not provide an all-or-nothing output transaction. No large retained result array is built. Result callbacks may run concurrently and out of order; use the index if needed. Adapter code must not await its own core shutdown.
- `auto` chooses bounded for ordinary fixed-resource work, scheduler for explicitly declared variable-resource/priority jobs, direct only for explicit trusted noninteractive opt-in. Explicit route override is available within these constraints. No device-tuned crossover threshold or automatic workload classification is claimed. Interactive jobs must declare a worker-isolated adapter (`execution:'worker'`); the trusted adapter must actually dispatch expensive work to a worker. Scheduling alone is not isolation.
- Direct and bounded routes reserve fixed resource lanes once with C22 ledger, limiting concurrency by all four resource dimensions; bounded uses the existing `runBounded` implementation. They conservatively hold the entire lane reservation through the batch. C23 scheduler uses per-task atomic admission and bounded lazy windows; priority applies within the window, not across unseen work. C20 storage, C21 workers and C24 Linux recovery remain composable adapter services, not automatically provisioned. No OS enforcement or physical RAM measurement.
- Task failure stops new admission and cooperatively aborts/drains admitted work. Failed cleanup retains the fixed-lane lease or C23 quarantine and blocks further batches. Explicit close retries cleanup; concurrent closes share the drain. An uncooperative driver can still prevent shutdown. A failure may occur after prior metadata callbacks; transactional publication is the caller's responsibility.

## Local regression and integration
Linux Node v22.16.0, unprivileged `nobody` account. `node --test c2[0-6].test.mjs r34.test.mjs`: **84 passed, 0 failed, 0 skipped** (69 C25 combined baseline plus 15 C26 tests). Includes 1,000 exact metadata results per route, fixed lane limits across dimensions, failure/iterator drain, cancellation, quarantine and failed retry, concurrent close, invalid metadata, late estimator failure, 12 real Node worker + disk-staged tasks, zero outstanding logical reservations and no residual job files. This is not the full historical repo test suite.

## Route tournament (same process and workload)
2,048 tasks per sample, seven measured samples per route with rotated order, one warmup. Direct concurrency 1; bounded and scheduler concurrency 4. Same C20 staging backend and checksum. Raw routes do not provide all facade checks. Synthetic Linux JS, no worker startup timed. Results are medians (ms):

| Workload | Raw direct | Raw bounded | Raw scheduler | C26 direct | C26 bounded | C26 scheduler |
|---|---:|---:|---:|---:|---:|---:|
| Tiny | 0.243 | 2.075 | 17.550 | 0.999 | 3.638 | 24.212 |
| 4 KiB staging | 74.776 | 73.038 | 104.395 | 89.725 | 76.870 | 101.335 |

The facade adds overhead, particularly for tiny jobs. C26 bounded was about 24% lower elapsed time than C26 scheduler on staging and 5.2% higher than raw bounded; results are host-specific, not universal. Preserve raw kernels for tight loops and do not route each pixel through the facade. No actual PDF compression improvement is claimed.

## Remaining gates
Research checkpoint, not production release. Full historical regression, actual browser integration, Android/PSS testing, C24 recovery integration, transactional output adapter and sustained soak remain pending. No native app changes. No merge to main or Toolbox.

Reproduce: `node --test src/core/experimental/c2[0-6].test.mjs src/core/experimental/r34.test.mjs` (unprivileged Linux for C24 permission test); `node src/core/experimental/c26-bench.mjs`.
