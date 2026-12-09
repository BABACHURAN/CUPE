# CUPE Core R7/R8 — lifecycle and architecture tournament
9 December 2026. Node v22.16.0, Linux, Intel Xeon Platinum 8573C, 4 available logical CPUs. Experimental only.

## R7
Supervisor-owned job directories. A real Node child runs the R6 pipeline with disk staging scoped under its private directory. Parent waits for child close, then removes only that directory. Crash test uses actual SIGKILL after a staged chunk and partial file exist. Three crashes recovered; timeout, pre-abort, active supervisor abort, normal restart and unrelated-file preservation verified. 30 R6 cancellations (10 each at process/verify/sink boundaries) rolled back without disk leftovers, and 20 submitted worker jobs cancelled with pool recovery. R3/R4 plus four R7 tests: 17/17 passed, 3.603 seconds. Full older R1–R6 suite not rerun this time. No browser or OS/power-loss recovery. No resume of interrupted work, no detached child support, no durable output publishing; supervisor is Node-only for trusted entrypoints. Parent must survive; an unconfirmed exit retains the directory. Cancellation is best effort for OS termination. R6 remains the transaction boundary for cooperative jobs.

## R8
60 measured jobs, 29,400 tasks including 19,800 tasks through R6 (42 jobs) and 9,600 inline reference tasks (18 jobs). Alternating synthetic 128x128 and 256x256 grayscale rasters. Threshold and 2x2 downsample. 3 repeats per cell; rotated configuration order; separate Node processes per count. Every pixel verified, hashes equal within each of six count/driver groups. All integrated jobs ended with zero tracked reservations, staged files and live workers. Peak root reservation 2,228,224 bytes (2.125 MiB) on an 8 MiB configured budget, independent of task count. Not actual RAM. Warm configuration uses one worker and two scratch allocations per job. Fresh baseline at 100 tasks only (100 workers and scratch allocations). Inline baseline skips worker/staging/transaction machinery, so it is a reference lower-overhead path rather than an equivalent architecture.

| Tasks | Driver | Inline ms | Warm memory ms | Warm disk ms | Fresh memory ms |
|---:|---|---:|---:|---:|---:|
| 100 | threshold | 30.29 | 83.07 | 154.59 | 3379.49 |
| 100 | resize | 58.86 | 76.88 | 126.20 | 3364.76 |
| 500 | threshold | 159.82 | 259.86 | 595.84 | not run |
| 500 | resize | 161.00 | 262.97 | 443.68 | not run |
| 1000 | threshold | 283.12 | 439.03 | 1126.32 | not run |
| 1000 | resize | 264.95 | 500.12 | 909.42 | not run |

Median wall time. Warm is ~40.7x/~43.8x faster than fresh at 100, but slower than inline at all measured medians. Disk staging costs time; use selectively for large intermediates, not all small work. No PDF/Android performance conclusion. The supervisor itself was tested for correctness but is not used by the R8 timing matrix. No process RSS/PSS measured. Initial all-count run timed out after 54/60 rows before final JSON; changed harness to checkpoint each row and reran all 60 in split-count runs. No results from interrupted run included. CSV holds all measured rerun rows with timing rounded to six decimals. JSONL checkpoints emitted by harness. No new external dependencies.

## Reproduction
From repository root:
```sh
node --test src/core/experimental/r34.test.mjs src/core/experimental/lifecycle.test.mjs
node src/core/experimental/architecture-tournament.mjs r8-100.json 100
node src/core/experimental/architecture-tournament.mjs r8-500.json 500
node src/core/experimental/architecture-tournament.mjs r8-1000.json 1000
```
Production scanner/compressor integration, QPDF lifecycle recycling, OPFS crash recovery, Android and real workloads remain release gates.
