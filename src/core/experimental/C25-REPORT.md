# C25 — Combined Core stress and execution-route tournament

Predecessor: C24 `25177c3da7d8e60c9938942613e2c36dedce0c69`. Research evidence only; no changes to C20–C24 production modules, main, browser labs or Toolbox.

## Regression and combined stress

Linux, Node v22.16.0, unprivileged `nobody` account. All 19 C20–C24 blobs reconstructed from prior transfer archives and verified against the GitHub blob SHA-1 identifiers; legacy bounded runtime, buffer pool, pipeline, disk backend and R3/R4 test/fixture hashes matched upstream. `node --test c2[0-5].test.mjs r34.test.mjs`: **69 passed, 0 failed, 0 skipped** (52 C20–C24, 13 R3/R4, four C25 integration tests). This is not the complete historical Core or whole-repository suite.

- 5,000 mixed-priority jobs in batches of at most 64: C23 admission, C20 RAM staging, scratch pool, exact 4 KiB byte checks (20,480,000 bytes), per-batch reservation and resource cleanup checks. Peak admitted concurrency 4.
- 48 real Node worker jobs: 36 successful with exact 4 KiB output checked against disk; 6 deliberate worker exits and 6 deliberate timeouts rejected; every worker and job scope cleaned, no outstanding reservations.
- Cancelled task with injected cleanup failure quarantines its reservation; explicit close retry succeeds.
- 128 MiB disk-backed pipeline with 256 KiB chunks, 2 MiB logical root capacity (1 MiB task estimate, 256 KiB scratch partition, 512 KiB storage partition), matching input/output SHA-256, committed sink, no retained staged files or outstanding reservations. Test elapsed 578.5 ms on this host; not a PDF or physical RAM test. The sink checks bytes without retaining the full output.

## Execution-route benchmark

2,048 jobs per trial, 7 measured samples per route after warmup, rotated order, median. Direct is sequential; both schedulers use concurrency 4. All staged routes use the same C20 storage backend; this isolates scheduling differences, not historical codec or storage differences. Synthetic single-process JS, no worker startup timed. CPU: AMD EPYC 9V74; host scheduling noise applies.

| Workload | Direct (ms) | Old bounded (ms) | C23 scheduler (ms) |
|---|---:|---:|---:|
| tiny | 0.251 | 2.718 | 17.256 |
| staged-4KiB | 68.604 | 65.462 | 84.675 |

C23 is 6.35x slower on tiny jobs and 29.3% slower in elapsed time on this staged workload versus the old bounded route. The extra admission, cancellation, cleanup and fairness features are not free. Do not make C23 mandatory for tiny/simple work; C26 should expose explicit policy routes, keeping interactive isolation and resource safety. Direct routing is only appropriate for explicitly authorized trusted noninteractive jobs. No universal speedup claim.

## Remaining gates

No sustained hours-long soak, actual physical RAM/PSS measurements, full historical Core regression, PDF quality, browser/Android compatibility or production integration verified. C25 is a research checkpoint, not a release. C26 should preserve the existing fast simple path and integrate the resource-aware scheduler when justified, then re-run regressions.

## Reproduce

`node --test src/core/experimental/c2[0-5].test.mjs src/core/experimental/r34.test.mjs` (Linux unprivileged; C24 permission tests skip under root).
`node src/core/experimental/c25-bench.mjs`
