# C27 — Full historical Core audit and transactional publication

Predecessor: C26 `149564d2dffe4d89caf98d15712f30cf83668fc3`. Research branch only; no changes to main, existing browser labs, production PDF/scanner engines, or Toolbox.

## Audit findings and changes

1. **C26 publication was not transactional.** Adds an optional `transaction` to `runBatch`: `resources` (nonempty declared vector), `stage(value,{index,signal})`, `commit()` and retry-safe `rollback()`. Mutually exclusive with `onResult`; nontransactional compatibility preserved. Ownership begins after reservation, before task admission. Fixed lane admission and scheduler capacity subtract the transaction's reserved vector. Stage callbacks receive scalar metadata only and can overlap / be out of order. A trusted adapter must manage its actual output, verify it, and ensure its staging allocations fit the reserved vector. `stage` must not publish external output. Commit starts only after task cleanup and scheduler drain and a cancellation check. Once commit starts, concurrent close/abort waits for its outcome (no rollback after successful commit). If commit fails, rollback is attempted. Failed rollback retains the transaction lease; failed task cleanup defers rollback until cleanup is confirmed by explicit close retry. No transaction accepted for invalid/pre-aborted requests. Caller owns any resources created before admission. No universal filesystem transaction or crash durability guarantee: the adapter must implement appropriate atomic publication and recovery. The real-file test uses same-directory rename of a synthetic fixture, not production output.
2. **C26 scheduler diagnostics omitted the active child ledger.** `stats().scheduler` now shows live or quarantined scheduler state; the root ledger holds the output transaction partition. Child scheduler capacity is the remaining budget, so the two current used vectors can be summed. `last` is an end-of-batch snapshot, not updated after explicit cleanup retries. CPU slots and bytes remain declared accounting, not OS enforcement.
3. **C20 temporary-store writer-abort errors were swallowed.** A write/abort double fault now quarantines the writer and attempted bytes, retains any RAM leases, prevents new operations and preserves both errors. Close retries the writer abort before backend deletion and release. A writer that already closed successfully is not aborted on subsequent cancellation. Backends and cleanup callbacks must be retry-safe; browser OPFS behavior is not yet verified.

## Test evidence

Local Linux, Node v22.16.0, unprivileged nobody account. Ran all historical `.test.mjs` / `.test.js` files present on the C26 research branch in the reconstructed source tree (see `c27-source-audit.json`), plus C27. **217 passed, 0 failed, 0 skipped: 202 historical + 15 new**. Includes C18/C20–C26, old bounded/storage/pipeline/lifecycle tests, P32 and R16 scanner parity, original scanner/PNG/Sauvola/packed-PDF/runtime suites. Tests cover real child/worker failures, cancellation, resource cleanup, actual file publication preserving prior bytes on stage failure, transaction failure and retry, live scheduler telemetry, budget partition, cancellation during commit and storage abort fault. Not a test of main's newer PDF compression labs, Android or browser.

Reproduce from branch root (Linux unprivileged account):
```
node --test src/core/experimental/*.test.mjs src/core/experimental/scanner/*.test.mjs tests/*.test.js benchmarks/competitive/*.test.js benchmarks/packed-pdf/*.test.js scan-lab/*.test.js
```

## Performance audit

Same-process C26/C27 comparisons, 2,048 tasks, seven rotated measured trials per route after warmup. Medians (ms); synthetic JS tiny and 4 KiB RAM staging tasks, not actual PDF compression or worker startup. Transaction route stages scalar checksums with 4 KiB declared memory, not real filesystem commit cost.

| Workload | Route | C26 | C27 no transaction | C27 transaction |
|---|---|---:|---:|---:|
| Tiny | Direct | 1.606 | 1.728 | 0.999 |
| Tiny | Bounded | 5.317 | 4.299 | 3.618 |
| Tiny | Scheduler | 34.627 | 28.406 | 25.270 |
| 4 KiB | Direct | 66.375 | 69.295 | 67.903 |
| 4 KiB | Bounded | 67.660 | 67.478 | 67.619 |
| 4 KiB | Scheduler | 89.973 | 92.810 | 87.454 |

No general speedup claim. Tiny timing is noisy; keep the simpler bounded route for ordinary tasks. Bounded staging shows no material change in this host run; direct/scheduler no-transaction medians increased by ~4.4%/~3.2%. Raw trials in `c27-results.json`. Reproduce with `node src/core/experimental/c27-bench.mjs /path/to/c26/src/core/experimental` from C27 and a C26 checkout at the predecessor.

## Remaining gates and decisions

C27 is a correctness and audit checkpoint, not a production release. Actual Scanner and PDF adapters still need migration; no browser/Android/physical-RAM or multi-hour soak claims. Linux C24 recovery remains same boot/PID namespace and conservative; empty unmarked directories after a failed final rmdir, OS reboot and browser recovery are not solved. Legacy R6 pipeline still poisons itself on cleanup failure instead of exposing an explicit cleanup retry; migrate through unified API rather than silently replacing historical route. The transaction contract assumes trusted adapters, cooperative cancellation, accurate resource estimates, and no reentrant await of the same Core's close. Output artifacts must be durable/published by adapter; no hidden quality reduction. Next: C28 scanner migration in a separate research branch, then C29 PDF integration and C30 lab before Android gates. Main and Toolbox must remain unchanged.
