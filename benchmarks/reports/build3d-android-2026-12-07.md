# Build 3D Android diagnostics — 2026-12-07

Status: experimental; not a release approval. Six uploaded sessions, Chrome 158 mobile, browser-reported deviceMemory 4 GiB, 8 logical processors, secure context. Frozen Alpha.3 c512c5d43892a06e51851b24bdb4cf94d772b08e; Build 2.1 and identical A/A copy 483197aab075424dea23d77de6bc23f953b88145; Build 3 d7a6d6a089abc9eec1d6f4a83caf14e186075bd3. Synthetic shadowed fixture seed 42, radius 15, k 0.2, R 128, budget 64 MiB. Eight warmup and 16 measured rounds per session, balanced four-engine execution order. All six reports complete.

## Measured results

Median wall times in ms. Throughput gain is the median of per-round baseline/candidate ratios minus one, not percentage latency reduction.

| Size / mode / offset | Alpha.3 | Build 2.1 | A/A | Build 3 | B3 IQR (ms) | Gain vs Alpha.3 | Gain vs 2.1 | B3 wins vs 2.1 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 MP cooperative 0 | 27.55 | 22.20 | 22.30 | 20.60 | 0.525 | 34.23% | 8.58% | 16/16 |
| 1 MP cooperative 1 | 27.40 | 22.00 | 22.15 | 20.40 | 0.325 | 34.40% | 8.31% | 14/16 |
| 1 MP no-yield 2 | 27.20 | 21.80 | 22.00 | 20.20 | 0.250 | 34.65% | 8.46% | 16/16 |
| 3 MP cooperative 1 | 91.20 | 74.40 | 74.40 | 64.75 | 1.450 | 40.80% | 15.32% | 16/16 |
| 12.53 MP cooperative 3 | 390.35 | 312.35 | 313.10 | 287.45 | 13.175 | 36.94% | 8.03% | 15/16 |
| 12.53 MP instrumented 0 | 393.20 | 310.00 | 310.10 | 285.65 | 5.575 | 37.48% | 9.23% | 16/16 |

Build 3 beat Alpha.3 in 96/96 measured rounds, Build 2.1 in 93/96. All 1,491,240,960 measured pixel comparisons reported zero mismatches (repeated synthetic fixtures, not unique pixels). All four kernels tracked the same output and scratch bytes: 1,016,000 at 1 MP; 3,024,000 at 3 MP; 12,582,912 at 12.53 MP. This is not physical RAM.

Instrumented 12.53 MP medians (wall minus measured timer wait is NOT CPU time): Alpha.3 10 yields, 43.60 ms wait, 350.30 ms remaining; Build 2.1 8, 34.85, 275.15; A/A 8, 34.75, 275.10; Build 3 7, 30.75, 255.40. Instrumentation can perturb timing. The 382.8 ms Build 3 cooperative outlier is retained. A/A paired ratios close to one and no-yield results support repeatability but do not identify JIT causality.

## Source reports

Uploaded raw report filenames (not yet archived in this branch):
- cupe-build3d-cooperative-1000x1000-offset0-1796603196841.json
- cupe-build3d-cooperative-1000x1000-offset1-1796603341683.json
- cupe-build3d-no-yield-1000x1000-offset2-1796603451427.json
- cupe-build3d-cooperative-1500x2000-offset1-1796603878000.json
- cupe-build3d-cooperative-3072x4080-offset3-1796603608893.json
- cupe-build3d-instrumented-3072x4080-offset0-1796603762295.json

[Diagnostic runner](https://github.com/BABACHURAN/CUPE/tree/dev-cbs-build3d-diagnostics/benchmarks/competitive).

## Release implications

The 10% incremental warm throughput goal was met at 3 MP only. Earlier pair-runner discrepancies remain a caution: warmup and execution context changed together, so causality is not established. Cold-start, physical Android browser memory, real-document validation and 2 GB device coverage remain open. Do not claim total scanner/PDF performance or integrate into Toolbox.
