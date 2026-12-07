# Alpha 4 — Android physical browser memory, 2026-12-07

**Preliminary single-pair study; no established physical RAM advantage for P32.** Both 100-operation workloads passed; final decoded hashes identical. This is the synthetic 3072×4080 shadowed fixture, not a photo-decoding or PDF test.

## Method and coverage
Device 22071219CI, MT6789V/CD, Android 14, Chrome 158 mobile, browser deviceMemory 4 GiB, 3,758,992 KiB MemTotal, 8 logical CPUs. Both plugged in; battery 22% (4A) and 24–25% (P32). Fixed 4A then P32 order; Chrome restarted for P32 per test instructions, but browser cache and OS state not reset or controlled. Lab revision ALPHA4-RAM-1, harness commit 6f92b16bbc86b5d8c62d9f037a3a6f65e1e2069f. Radius 15, k .2, R 128, seed 42, 64 MiB tracked budget. 12 s idle, 100 consecutive operations, 12 s cooldown; final blob retained until verification. No forced GC. Shared imports present in both workers. ADB monitor v3 global dumpsys meminfo, process inventory before/after. Clock offset +2498.324 ms (93.394 ms RTT) and +2501.871 ms (98.823 ms RTT). Classify only complete sampler intervals entirely within device-clock phase after offset; exclude overlapping boundaries, pre-idle, verification and post-run. Whole sampler interval is a conservative proxy for unknown precise meminfo snapshot time. Nominal 1 s sampling, actual median duration 4.0105 / 3.905 s. PSS and RSS coverage complete in 23/24 and 16/16 samples; all phase-classified rows complete. One invalid post-run 4A sample excluded. Both CSV files match their JSON metrics exactly. No reported command errors. Monitor stopped before nominal 120 s but covered each workload and cooldown. Only 2 idle and 2 cooldown observations per engine, and 10 vs 6 active observations. No instantaneous peaks.

## Measured memory
![Android phase medians](assets/alpha4/android-physical-pss.svg)

| Metric | 4A MiB | P32 MiB |
|---|---:|---:|
| Idle median PSS (n=2 each) | 335.444 | 395.130 |
| Workload median PSS (n=10/6) | 355.847 | 358.323 |
| Workload sampled max PSS | 366.051 | 371.037 |
| Cooldown median PSS (n=2 each) | 334.570 | 283.458 |
| Idle median RSS | 482.406 | 776.885 |
| Workload median RSS | 466.975 | 582.211 |
| Workload sampled max RSS | 500.469 | 598.230 |
| Cooldown median RSS | 416.137 | 462.842 |
| Workload PSS max minus idle median | 30.606 | -24.093 |

P32 active PSS median is 0.70% higher; sampled max 1.36% higher; cooldown median 15.28% lower. The negative baseline-adjusted P32 value is a decline in measured total Chrome PSS, not negative allocation or a valid percentage memory-saving estimate. Idle baseline differs by 59.69 MiB; system swap usage and browser process residency change during tests. Do not claim causality. RSS double-counts shared pages. Using midpoint phase classification instead, active median PSS 354.691/358.323 MiB, same active maxima; idle median 331.318/389.008 MiB. Conclusions unchanged. Sampled system CPU median during fully contained workload windows 43.69%/34.29%; not engine CPU. Maximum CPU temperature during these windows 60.237/55.926 C; thermal status 0 for all samples, not proof that clocks were identical. Boundary samples excluded from temperature comparison.

## Sustained pipeline performance
![Sustained workload durations](assets/alpha4/android-ram-workload.svg)

| Metric | 4A | P32 |
|---|---:|---:|
| First operation ms | 621.60 | 460.80 |
| Median all 100 ms | 421.15 | 256.55 |
| Warm median ms (99 operations) | 420.90 | 256.50 |
| Warm IQR ms | 31.75 | 6.50 |
| Warm min–max ms | 401.6–716 | 249.7–327 |
| Workload phase seconds | 44.240 | 26.169 |
| Tracked pipeline bytes | 12,598,293 | 117,674 |
| PNG bytes (every operation) | 66,407 | 11,561 |

Ratio of warm medians 1.64094× throughput, 39.06% shorter median latency; workload wall time reduction 40.85%. Separate fixed-order sessions, not paired randomized timings. Tracked allocation 99.07% lower, not measured physical RAM savings. Output size reduction 82.59% on this fixture. Both reports complete, input SHA-256 911b1e9d67a0541ea87eac499eda5c81c715484c6edaf608ccb212eb66556b77; final decoded SHA-256 6eb1b69830c109f1a3c34d89a820c5b84c26423fa1df1f9ca4c9ba18b5971650. Final outputs match by hash; intermediate 99 outputs per session not independently decoded/compared.

## Decision
Retain P32 as speed-first binary scanner. Physical Android PSS advantage remains inconclusive: different initial memory states, small sample counts, sequential slow sampling, fixed order and differing work durations. Repeat in reverse order with comparable idle PSS, ideally four balanced pairs; longer idle/cooldown and sustained workload windows or faster focused sampler. No need to retest correctness for this fixture. Do not promote physical RAM claim or modify stable tag, main or Toolbox. 2 GB validation remains outstanding.

## Raw source provenance
Six uploaded files inspected directly, raw data not published:
- report(20261207-033532).json: a2dc56a5bce7e4aada6dffba33e5a785c3d717c5c84ea46ba566d53d266dab12
- samples(20261207-033530).csv: d2b73564c9a99344699e55d8d1b16edc6c0bb5f97ecd2be91249ec1eeb2ef20a
- cupe-alpha4-ram-4A-1796614254935.json: 3a34c68422904e9839f2e2fbf909ee6eda45c1b7a3e6c6e5ebfb70594487428c
- report(20261207-033541).json: 7e49ea4611e60350fff6c3edeb3ff7537d4ea06eb68ae1730540fc6fe60aea75
- samples(20261207-033540).csv: 2e05081e3d14c4a3e67dfc79e3e8d7ba6e677abf5e1676007a37108e95e0664b
- cupe-alpha4-ram-P32-1796614428358.json: 6e5d66071e927037b367016e22d1b2e223157d87c52b0426c0baab6d6534dfa0
