# C20 — Indexed staging and failure-safe accounting

Base: research/cupe-core `038f6c8eeab3cdf84b7d485dfa484ac867d72b20`. The local baseline storage, artifact stream, and budget modules were extracted from the C19.9.1 source bundle; their Git blob IDs match the Core branch (temp-store `c44a08d`, artifact-stream `9628563`, bounded-runtime `4fca968`). Only storage and output delivery are changed. This research is not integrated into any published PDF lab or the Toolbox.

## Findings and changes

- Old RAM backend scans prior chunks from offset zero for every read. Index chunk start offsets and binary-search the first intersecting chunk, then copy only the required bytes. Sequential reads of N equal chunks change from quadratic chunk visits to O(N log N) lookups plus copying. No claim about physical memory or OPFS throughput.
- Copy `Uint8Array` input with a new backing store, including Node Buffer subclasses whose `slice()` aliases source memory.
- Add a configurable total nonempty chunk count cap of 16,384 per store (in addition to existing byte/file quotas); count and peak are exposed separately. This is a conservative new research policy, not a measured universal threshold. Large streams using very small chunks can be rejected; callers may choose a larger chunk size or explicitly configure the cap.
- Charge attempted memory-backed writes before the backend call; if a backend copies and then throws, keep its full reservation until confirmed deletion. Failed deletion poisons the store; failed close retains leases for retry. Accounting for failed partial writes is deliberately conservative.
- Reject invalid read types/lengths and preserve both sink and cleanup errors in `deliverOutput`.

## Verification

`node --test c20.test.mjs` on Node v22.16.0 / Linux x64: **10 passed, 0 failed, 0 skipped**, including variable unaligned reads, quota/metadata cap, after-copy fault, failed removal, close retry, invalid reads, dual errors, smallest verified candidate, cancellation, and mutable Buffer ownership. Tests ran against exact matched base modules plus the changes in this directory. Existing full Core regression suite and browser/OPFS validation are pending.

## Microbenchmark

`node c20-bench.mjs` loads baseline from the base Git commit; optionally pass the exact baseline source file path. One warmup and five measured iterations per variant. Results below are read medians (RAM backend only, sequential fixed-size reads).

| Payload | Chunk | Baseline ms | Indexed ms |
|---|---:|---:|---:|
| 8 MiB | 256 KiB | 0.826 | 0.807 |
| 32 MiB | 256 KiB | 4.398 | 3.895 |
| 32 MiB | 8 KiB | 42.193 | 16.783 |

The fragmented workload was ~2.51x faster in this run. The standard-chunk improvement is much smaller and may vary across runs. Raw samples and write timings are in `c20-results.json`. These are local synthetic measurements, not Android or PDF compression results. Chunk metadata overhead is bounded by count, not fully included in tracked payload byte accounting; no physical RAM guarantee.

## Gate

Research-only candidate. Keep the browser lab versions unchanged until integration/regression and device tests are separately approved. Next: scheduler failure propagation and worker retirement fault tests, followed by unified resource-ledger telemetry. Do not treat this as a V6 release.
