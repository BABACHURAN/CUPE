# Build 4A + PNG vs Build 5 — browser process memory

[CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47735967206), revision e9191ed4b3d055607c50051731293c5c231bffd4, passed all eight isolated sessions. Source: CI summary log, not independently downloaded raw artifact. Linux Chrome Chrome/158.0.8127.88, AMD EPYC 7763 64-Core Processor, 4 logical CPUs. 12.53 MP synthetic shadowed fixture, identical parameters and input; fresh browser profile per session, 4 paired sessions in balanced AB/BA order, 1 cold + 7 warmup + 24 measured operations per profile. PSS/RSS sampled nominally every 100 ms. Decoding final PNG after memory sampling, no forced GC. Final decoded filter-0 scanline SHA-256 identical across eight sessions: 070c3ae3563df6ab8074d8163b920d7f22232d79bbf9a1e040273debba6de395. Final PNG size 66407 bytes in every session.

## Session-level medians (MiB)

| Engine | Pair | Idle PSS | Active PSS | Workload sampled peak PSS | Active increase | Peak increase | Warm median ms | Complete active samples |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| 4A+PNG | 1 | 447.27 | 486.20 | 525.95 | 38.93 | 78.69 | 191.75 | 46/46 |
| 4A+PNG | 2 | 464.36 | 510.20 | 543.27 | 45.84 | 78.92 | 191.55 | 47/47 |
| 4A+PNG | 3 | 464.89 | 509.14 | 549.53 | 44.25 | 84.64 | 189.80 | 46/46 |
| 4A+PNG | 4 | 464.75 | 500.28 | 545.30 | 35.53 | 80.56 | 190.10 | 46/46 |
| 5 | 1 | 453.47 | 484.99 | 519.59 | 31.52 | 66.12 | 207.75 | 52/52 |
| 5 | 2 | 465.94 | 497.85 | 528.42 | 31.91 | 62.48 | 217.45 | 54/54 |
| 5 | 3 | 465.53 | 498.59 | 531.46 | 33.06 | 65.93 | 208.45 | 51/51 |
| 5 | 4 | 466.97 | 499.14 | 530.98 | 32.17 | 64.01 | 211.00 | 52/52 |

## Median across four sessions per engine

| Metric | 4A+PNG (MiB) | Build 5 (MiB) | Reduction |
|---|---:|---:|---:|
| Idle PSS | 464.55 | 465.73 | -0.25% |
| Active median PSS | 504.71 | 498.22 | 1.29% |
| Sampled workload peak PSS | 544.29 | 529.70 | 2.68% |
| Active increase over idle | 41.59 | 32.04 | 22.97% |
| Sampled peak increase over idle | 79.74 | 64.97 | 18.52% |
| Idle RSS | 1866.82 | 1858.89 | 0.42% |
| Active RSS | 1944.63 | 1936.04 | 0.44% |
| Sampled peak RSS | 1987.36 | 1967.80 | 0.98% |

Median paired savings: active PSS 5.88 MiB, sampled absolute peak PSS 14.59 MiB, baseline-adjusted active increase 9.30 MiB, baseline-adjusted sampled peak increase 16.49 MiB. All four pairs favor Build 5 on all four PSS metrics. Peak-increase paired savings range 12.56–18.71 MiB. Median-of-session warm latency 190.83 vs 209.72 ms; Build 5 slower by 9.90% under sampling. Not comparable directly to unsampled timing.

## Interpretation

Build 5 reduces real sampled Linux browser PSS consistently, but not by 99.10%; that number is explicit tracked allocation reduction only. Whole-browser sampled peak falls about 2.68%, while baseline-adjusted peak increase falls about 18.52% comparing medians. Four pairs are preliminary, not a significance claim. RSS double counts shared pages; use PSS primarily. Idle sampling misses some processes, measured coverage complete; samples take around 55–59 ms, so snapshots are sequential and short peaks may be missed. Android and 2 GB devices require independent validation. No production changes.

## Graph

![Sampled peak increase above idle: earlier Build 5 only](assets/alpha4/prior-build5-physical-ram.svg)

[Consolidated release evidence](alpha4-release-report.md).
