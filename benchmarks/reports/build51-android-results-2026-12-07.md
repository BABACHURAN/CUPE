# CBS Build 5.1 — Android results, 2026-12-07

Six user-supplied CBS-51-OPT-1 JSON files read directly in full. Chrome 158 mobile, browser-reported 4 GiB deviceMemory, 8 logical CPUs, native scheduler backend. Seed 42, radius 15, k .2, R 128, 64 MiB budget. All sessions complete, six distinct measured orders, all six engines present every round; five exact decoded comparisons per round checked, including warmup. Medians and paired Build 5/candidate ratios recomputed from raw measured samples and checked against report summaries.

## Uninstrumented performance (ms)

| Fixture | Warmup/measured | Offset | 4A+PNG | 5 | T32 | Y16 | Y32 | P32 | P32 IQR | Paired 5/P32 | Paired 4A/P32 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 MP shadowed | 6/12 | 0 | 31.90 | 32.55 | 30.30 | 30.75 | 30.25 | 21.35 | 0.400 | 1.51891 | 1.47058 |
| 3 MP shadowed | 6/12 | 0 | 90.75 | 92.30 | 89.40 | 87.95 | 86.80 | 65.20 | 2.950 | 1.44068 | 1.41485 |
| 12.53 MP shadowed | 6/12 | 0 | 392.20 | 440.80 | 379.60 | 359.15 | 361.35 | 252.65 | 5.775 | 1.73990 | 1.54574 |
| 12.53 MP document | 6/24 | 1 | 392.20 | 436.60 | 378.95 | 357.05 | 360.75 | 252.10 | 5.750 | 1.72353 | 1.55308 |
| 3 MP document | 6/24 | 2 | 93.80 | 92.70 | 89.25 | 87.25 | 87.30 | 65.00 | 2.675 | 1.45132 | 1.43955 |

P32 beats both frozen baselines in all 84 uninstrumented rounds. Large-image paired throughput gain vs 5 = 72.35–73.99%; vs 4A = 54.57–55.31%. Ratio-of-medians latency reduction vs 5 = 42.26–42.68%, not 50%. Large-image P32 ranges 247.3–258.4 and 250.4–262.1 ms. Both comfortably under the 400 ms target. Y16 retains 8-bit contract and beats 5 and 4A in all 36 large-image performance rounds.

## Separate diagnostic session, 12.53 MP shadowed, 6/12, offset 0

| Engine | Median ms | Median yields | Median yield wait ms | Median residual wall ms |
|---|---:|---:|---:|---:|
| 4A+PNG | 392.00 | — | — | — |
| 5 (instrumented equivalent) | 434.70 | 21 | 66.75 | 366.45 |
| T32 | 374.90 | 10 | 18.45 | 355.45 |
| Y16 | 360.50 | 21 | 1.65 | 358.65 |
| Y32 | 355.25 | 10 | 0.80 | 354.60 |
| P32 | 256.95 | 7 | 0.60 | 256.40 |

Instrumentation is not frozen 5; residual wall is not CPU time. Results support scheduling overhead reduction, and further benefit from packed pipeline. Do not attribute the full gain to any single mechanism.

## Tracked allocation and PNG size

| Size | 4A tracked bytes | 5/Y16/Y32/T32 tracked bytes | P32 tracked bytes | 8-bit PNG bytes | 1-bit PNG bytes |
|---|---:|---:|---:|---:|---:|
| 1 MP | 1065065 | 81065 | 82520 | 8040 | 1257 |
| 3 MP | 3064543 | 88543 | 90894 | 21278 | 3733 |
| 12.53 MP | 12598293 | 113685 | 117674 | 66407 | 11561 |

At 12.53 MP, P32 charges 114.916 KiB, 99.066% less than 4A; 3,989 B more than 5. PNG size reduction 82.591%. Tracked allocation excludes caller input, retained output, native queues, GC and other overhead. Physical RAM not measured for 5.1. Equal PNG sizes across different fixtures do not establish identical cross-fixture output.

96 measured rounds, 576 executions, 3,608,102,400 measured decoded comparisons (2,856,076,800 uninstrumented), 4,946,140,800 including warmups, zero mismatches.

## Decision
P32 leading binary-scanner candidate, Y16 leading 8-bit compatibility candidate on large Android fixtures. No automatic use of 1-bit for continuous-tone images. Real camera scans, varied content including noisy scans, PDF consumer compatibility, physical PSS and 2 GB device validation pending. No production promotion. Prioritize these gates, then PDF engine.

## Raw report provenance (SHA-256)
- cupe-build51-performance-shadowed-1000x1000-1796611486930.json: ded2d95a6edeabd9a7a86268c6fb6e851be8ae2f65e7fe4d20acdc1603fbf8ef
- cupe-build51-performance-shadowed-1500x2000-1796611508951.json: a95bbd549ee3e7240ced5fa3df96115c99a099416de486e0b78325684dfc2fce
- cupe-build51-performance-shadowed-3072x4080-1796611582909.json: 6c8a0b6187b0618cf6a7ac4e879865a85303a0c8c3d4cdd990779ae71f64f638
- cupe-build51-diagnostic-shadowed-3072x4080-1796611647229.json: cb61a72b666ba6c1632bd1818cccf3ed64fd31d2cf6ba12cbd9ac36cb606b224
- cupe-build51-performance-document-3072x4080-1796611756926.json: 8cc60f3de70812df7457bb3490ac092380feca9b1568cccb004ea10cd4e2bd33
- cupe-build51-performance-document-1500x2000-1796611802117.json: 0ea98c441aad9bc614829ccd81f7a73a2eb9a61ad3085ad194d8d365bde92636
Raw reports remain in chat, not archived in repository.

## Graphs

![Android pipeline timing](assets/alpha4/android-large-pipeline.svg)

![Paired throughput gain](assets/alpha4/android-throughput.svg)

![Scheduler wait](assets/alpha4/scheduler-wait.svg)

![PNG size reduction](assets/alpha4/png-reduction.svg)

![Tracked allocation comparison](assets/alpha4/tracked-allocation.svg)

[Consolidated release evidence](alpha4-release-report.md).
