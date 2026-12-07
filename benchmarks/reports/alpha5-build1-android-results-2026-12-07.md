# Alpha 5 Build 1 — Physical Android PDF performance

Source: six completed user-exported alpha5-build1-mobile JSON reports, shadowed deterministic fixtures, 300 DPI, Chrome 158 Mobile, browser-reported deviceMemory 4 GiB and 8 logical processors. Device model and installed RAM are not independently established. Frozen writer blob SHA `95af4071fe20476793c98502c331402a3b6aa578`. One warmup and 4 or 6 measured paired rounds per workload; alternating engine order. Same P32 PNGs passed to both engines. Timing covers PDF embedding and Blob serialization, not input scanning, verification, disk writing, or full Blob materialization. Source reports were re-read; summary is aggregated, no raw device logs or personal photos published.

| Dimensions | Pages | Rounds | Baseline median ms | Packed median ms | Median ratio | Baseline bytes | Packed bytes | Size reduction | Measured compared pixels |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1003 × 129 | 1 | 6 | 23.65 | 15.95 | 1.48× | 3096 | 1088 | 64.86% | 776322 |
| 1500 × 2000 | 1 | 6 | 340.95 | 16.90 | 20.17× | 37788 | 4459 | 88.20% | 18000000 |
| 3072 × 4080 | 1 | 4 | 1442.05 | 21.60 | 66.76× | 131539 | 12289 | 90.66% | 50135040 |
| 1003 × 129 | 3 | 4 | 58.15 | 29.05 | 2.00× | 8062 | 2795 | 65.33% | 1552644 |
| 1500 × 2000 | 3 | 4 | 1015.75 | 43.60 | 23.30× | 112159 | 12906 | 88.49% | 36000000 |
| 3072 × 4080 | 3 | 4 | 4251.70 | 23.60 | 180.16× | 393382 | 36393 | 90.75% | 150405120 |

All six workloads completed. 28 measured pairs; 27/28 individual measured rounds favored packed. Exactly 256,869,126 compared pixels in measured rounds (319,521,714 including warmups), zero mismatches. Counts represent repeated comparisons, not unique source pixels. Highest median speed ratio 180.16× for three 3072×4080 pages; maximum file-size reduction 90.75%. This is specialized binary-scan PDF embedding, not general PDF compression or full scanner acceleration.

![Android PDF embedding speed](assets/alpha5/android-pdf-speed.svg)

## Sustained fully materialized PDF and ADB PSS study

Separate 30-operation sessions, one 3072×4080 shadowed page, seed 42, 300 DPI, same 11,561-byte P32 PNG. Fixed target cadence 3 seconds, 30 s idle, approximately 90 s active (baseline overran), 30 s recovery. Each operation generated PDF and read all Blob bytes into an ArrayBuffer. No pixel verifier or forced GC in this study.

| Metric | Toolbox baseline | Packed |
|---|---:|---:|
| Operations | 30 | 30 |
| Median total latency, ms | 1806.40 | 23.50 |
| Minimum total latency, ms | 1380.40 | 12.60 |
| Maximum total latency, ms | 6220.00 | 118.90 |
| Median output bytes | 131539 | 12289 |
| Deadline misses | 8 | 0 |
| Valid ADB samples | 62 | 75 |
| Median sample duration, s | 2.721 | 2.530 |
| Idle median PSS, MiB (n) | 391.83 (12) | 255.07 (11) |
| Active median PSS, MiB (n) | 346.36 (24) | 265.18 (34) |
| Active sampled maximum PSS, MiB | 497.69 | 276.44 |
| Recovery median PSS, MiB (n) | 247.61 (11) | 331.23 (12) |

Both ADB ZIPs were labelled packed. Browser phase timestamps identify the earlier recording as packed and later recording as baseline; matching uses estimated phone midpoint time in each CSV and the half-open browser phase intervals. Whole-session counts include readings outside those phases. No sampling errors. PSS is summed over matching Chrome process names and may omit other attributed processes. Clock synchronization is approximate, sampling is non-instantaneous, and short-lived peaks may be missed.

![Observed Android PSS by phase](assets/alpha5/android-pss.svg)

Observed active median was 23.44% lower and sampled active maximum 44.46% lower in the packed session. These differences are **not demonstrated causal physical RAM savings**: idle baselines differ by ~137 MiB, recovery is higher for packed, one session per engine, no counterbalanced repetition. Fully materialized latency median ratio 76.87× (98.70% lower), with zero packed deadline misses. These timings include materialization, but not scanning, disk write, or pixel verification.

## Release gates

Real photographs and 10/30/50/100-page Android stress workloads are not yet validated. The standalone lab verifies packed samples against P32, not arbitrary original color preservation. Visual readability, independent renderer tests, wider low-end hardware and 2 GiB devices remain outstanding. Raw phone logs retained privately by tester; this aggregate report is not a substitute for raw evidence. No Toolbox production integration.

Related: [cloud benchmark evidence](alpha5-build1-cloud-results.json), [research specification](../../docs/alpha5-packed-pdf-plan.md).
