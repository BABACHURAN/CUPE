# Build 5.1 — Linux Chrome benchmark results (2026-12-07)

Source: [CI run 47737347580](https://github.com/BABACHURAN/CUPE/actions/runs/47737347580), job 146360453958, B51_RESULT and B51_NATIVE log records. Revision ad33efdb66c649fc60b24bc3e1b944bf115e980d. All jobs passed. Results transcribed from logs; no claim that artifact bytes were independently downloaded. Native scheduler backend. Six warmup rounds and twelve measured rounds in each session, balanced six-engine order, same synthetic input, same radius 15, k 0.2, R 128, 64 MiB budget. Pipeline time includes threshold + encoding, not fixture creation or decoded verification.

![Linux Chrome pipeline medians at 12.53 MP](assets/alpha4/cloud-latency.svg)

| Mode / fixture | Offset | 4A + PNG ms | 5 ms | T32 ms | Y16 ms | Y32 ms | P32 ms | P32 IQR ms | Paired 5/P32 | Compared pixels |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 MP shadowed | 0 | 9.20 | 8.40 | 8.20 | 8.15 | 8.25 | 6.40 | 0.225 | 1.3333 | 60000000 |
| 3 MP shadowed | 1 | 26.00 | 24.20 | 22.95 | 23.45 | 23.10 | 18.25 | 1.050 | 1.3277 | 180000000 |
| 12.53 MP shadowed | 0 | 109.90 | 105.50 | 98.40 | 93.85 | 94.80 | 74.95 | 3.375 | 1.3792 | 752025600 |
| 12.53 MP shadowed | 3 | 109.80 | 105.75 | 95.25 | 93.45 | 94.65 | 75.10 | 1.800 | 1.3729 | 752025600 |
| 3 MP noise | 2 | 225.70 | 243.00 | 218.40 | 218.75 | 220.05 | 46.30 | 0.800 | 5.2260 | 180000000 |
| 3 MP uniform | 4 | 24.35 | 23.85 | 22.20 | 21.85 | 22.10 | 18.25 | 0.500 | 1.2893 | 180000000 |
| Diagnostic 12.53 MP | 1 | 110.70 | 103.30 | 94.30 | 93.40 | 94.65 | 74.30 | 2.200 | 1.3771 | 752025600 |

Measured comparisons 2,856,076,800 including diagnostic, zero mismatches. Native browser decoding of a separate 1003×129 image: 129,387 pixels, zero mismatches. Diagnostic Build 5 is the instrumented timer16 equivalent; exclude diagnostic session from headline throughput. The 5.23× noisy fixture result is not an Android or general-document performance claim. No physical RAM measurements in this workflow.

| Fixture | 8-bit PNG bytes | Packed PNG bytes |
|---|---:|---:|
| 1 MP shadowed | 8040 | 1257 |
| 3 MP shadowed | 21278 | 3733 |
| 12.53 MP shadowed | 66407 | 11561 |
| 3 MP noise | 472975 | 378519 |
| 3 MP uniform | 7097 | 1976 |

See the [consolidated release report](alpha4-release-report.md) for the remaining limitations and validation gates.
