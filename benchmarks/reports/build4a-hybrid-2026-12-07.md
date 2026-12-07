# Build 4A hybrid — 2026-12-07

[CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47726292229) passed Node 22/24 and Chrome. [Raw reports](https://github.com/BABACHURAN/CUPE/actions/runs/47726292229/artifacts/16020130414). Values derived from CI log summaries, not independently downloaded artifact bytes. Kernel blob cd243092f95c59c65e2abba01eaff81159f10582.

Specialize the reciprocal interior loop; keep numerical guards, exact division fallback, Float64 columns and scheduling. Balanced four-engine same-worker tests, 8 warmups and 16 measured rounds, shadowed synthetic fixture seed 42, default parameters; no physical RAM sampler.

| Size | Offset | Alpha.3 ms | B2.1 ms | B3 ms | B4A ms | Paired throughput gain vs Alpha.3 | vs B2.1 | vs B3 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1000×1000 | 0 | 9.75 | 7.60 | 8.10 | 7.20 | 34.72% | 5.56% | 13.19% |
| 1000×1000 | 1 | 9.75 | 7.65 | 8.10 | 7.20 | 36.37% | 6.99% | 11.88% |
| 1500×2000 | 0 | 28.80 | 22.60 | 23.75 | 21.40 | 34.11% | 5.12% | 10.75% |
| 1500×2000 | 1 | 28.85 | 22.60 | 23.90 | 21.45 | 34.97% | 6.05% | 11.68% |
| 3072×4080 | 0 | 134.20 | 102.20 | 111.05 | 96.65 | 37.83% | 5.39% | 14.93% |
| 3072×4080 | 1 | 132.70 | 101.70 | 111.05 | 96.50 | 37.47% | 5.56% | 15.18% |

1,587,240,960 measured comparisons, zero mismatches. Tracked output plus scratch unchanged: N+16w.

## Isolated worker sessions, 12.53 MP

Fresh workers in one Chrome browser, not independent browser profiles. First operation excludes imports and fixture generation.

| Engine | Repeat | First operation ms | Warm median ms | Warm IQR ms |
|---|---:|---:|---:|---:|
| alpha3 | 1 | 133.70 | 131.95 | 0.60 |
| build21 | 1 | 106.20 | 101.80 | 8.33 |
| build3 | 1 | 111.80 | 110.85 | 0.52 |
| build4a | 1 | 110.40 | 96.60 | 1.20 |
| build4a | 2 | 117.00 | 96.40 | 0.55 |
| build3 | 2 | 116.00 | 111.30 | 2.63 |
| build21 | 2 | 112.60 | 101.50 | 0.62 |
| alpha3 | 2 | 134.10 | 132.60 | 2.55 |

Build 4A has fastest warm median in every balanced session and both isolated sessions, but does not consistently win first operation. Build 3's warm regression vs Build 2.1 persists even without PSS sampling in Linux Chrome, both balanced and isolated contexts; this does not establish the precise JIT cause or resolve the Android reversal. No Android performance/physical RAM result for 4A. No release promotion. Next independent experiment: guarded threshold bypass and deferred variance, with exact fallback.
