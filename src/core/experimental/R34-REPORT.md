# CUPE Core R3–R4 — experimental results
9 Dec 2026, local Node synthetic workloads. R1–R4 21/21 tests passed on rerun. R3: 500 scratch operations, 500 allocations fresh vs 3 pooled, medians 21.441 vs 6.811 ms. R4: 24 tasks, fresh 893.88 ms, warm 1/2/4 workers 59.41/54.43/53.65 ms, 2 warm workers cloning 67.27 ms. All variants same checksum. Maximum measured worker cancellation 3.05 ms (10 samples). These measurements are microbenchmarks, not PDF or Android results. Browser execution blocked by local navigation policy. QPDF-specific reset and recycling must be validated before warm reuse. Scratch views must not be retained after release or transferred. Scheduler and pool need a separate budget partition to avoid double-counting. One warm worker is a provisional default.
 
Reproduce from repository root:
```sh
node --test src/core/experimental/bounded-runtime.test.mjs src/core/experimental/r34.test.mjs
node src/core/experimental/r34-benchmark.mjs r34-results.json
```
