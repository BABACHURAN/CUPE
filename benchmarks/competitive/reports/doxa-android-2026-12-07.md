# CUPE vs Doxa — focused Android benchmark report

**Date:** 7 December 2026 (IST). Tests conducted on 6 December UTC. **Status:** preliminary single-device results; benchmark-only, not a production release.

[Recomputable sample data](doxa-android-2026-12-07.json) · [Desktop results](doxa-desktop-2026-12-07.md) · [Paired browser build](https://github.com/BABACHURAN/CUPE/actions/runs/47709551186) · [Memory lab build](https://github.com/BABACHURAN/CUPE/actions/runs/47711003546)

## Executive summary

Doxa was faster on every measured Android pair. Both implementations produced identical binary output for the tested synthetic fixtures. In one isolated 30-operation session per engine, CUPE showed a 40.6% smaller maximum sampled PSS increase above its own idle baseline (66.11 vs 111.37 MiB). Absolute median workload browser PSS was almost identical (411.18 vs 411.61 MiB). This is a preliminary indication, not evidence that CUPE universally uses 40.6% less RAM.

## Method

One 4 GB-class Android device, model 22071219CI, MT6789V/CD, Android 14 (ADB), Chrome 158, 8 logical processors exposed to the browser, MemTotal 3,758,992 KiB. Browser deviceMemory reports 4 GiB, a coarse hint only. Paired runs use identical deterministic shadowed grayscale fixtures (seed 42, radius 15, k 0.2, R 128), two warmups and ten measured alternating pairs per size. Timing is caller-owned grayscale to caller-owned binary, including allocations, copies and cleanup; fixture generation, hashing, scoring and module initialization are excluded. Production CUPE cooperative scheduling; Doxa WASM is synchronous inside a dedicated worker. No new production dependency.

Paired build: `433526bff64aa2848a8b378ab44645b90ebfa05d`. Memory build: `27abf8d8d46ad4baf4e5ddb925a51ec21585b375`. Doxa source: `f95c0c04a49287d17f53c7582162ef6278309b6f`; pinned binary hashes and fixture hashes in linked JSON.

## Paired speed and quality

| Resolution | CUPE median (ms) | Doxa median (ms) | Doxa speed ratio | Compared pixels | Mismatches |
|---|---:|---:|---:|---:|---:|
| 1000 × 1000 | 27.40 | 19.40 | 1.41× | 10,000,000 | 0 |
| 3072 × 4080 | 422.30 | 230.40 | 1.83× | 125,337,600 | 0 |

40/40 measured engine calls successful, Doxa faster in all 20 pairs. IQR (CUPE / Doxa): 1.50 / 0.075 ms at 1 MP; 12.475 / 0.90 ms at 12.53 MP. Both scored precision, recall and F1 of 1.0 against synthetic ink masks. No OCR or real-document quality claim. Repeated comparisons are not independent unique pixels.

## Isolated memory workload

Each engine separately processed the identical 3072 × 4080 grayscale fixture, no retained comparison output or ink mask. 15 s baseline, setup plus two warmups, 30 operations started at 2 s intervals over 60 s, then 15 s cooldown. Monitor v2 collected 35 samples per session, 70/70 with full coverage of four matching Chrome processes. JSON and CSV aggregate fields cross-checked. Target interval 2 s; actual sample durations approximately 3–4.4 s. Device plugged in, battery 12%, sampled thermal status 0 throughout. Session order CUPE then Doxa.

Phase classification: convert worker UTC boundaries to seconds relative to collector metadata UTC start. Include only samples whose entire elapsed-to-elapsed-plus-duration interval lies inside a phase. Assumes phone and PC UTC clocks are aligned; no independent clock synchronization measurement. Each baseline has 3 samples and each workload has 16; boundary samples are excluded. PSS units: KiB / 1024 = MiB. Incremental values subtract each session's own idle median.

| Metric | CUPE | Doxa |
|---|---:|---:|
| Idle median PSS (MiB) | 359.17 | 320.60 |
| Workload median PSS (MiB) | 411.18 | 411.61 |
| Maximum sampled workload PSS (MiB) | 425.28 | 431.97 |
| Median PSS increase (MiB) | 52.01 | 91.01 |
| Maximum sampled increase (MiB) | 66.11 | 111.37 |
| Cooldown median PSS (MiB) | 379.60 | 375.53 |
| Post-cooldown median PSS (MiB) | 365.20 | 331.63 |
| Isolated operation median (ms) | 388.20 | 231.90 |
| Isolated operation IQR (ms) | 7.85 | 4.70 |
| Measured operations completed | 30/30 | 30/30 |
| Highest sampled CPU temperature (°C) | 44.74 | 45.01 |

CUPE's incremental median is 42.9% lower and incremental sampled maximum 40.6% lower in these sessions. Doxa's isolated median speed ratio is 1.67×. CUPE tracked allocation 12 MiB and Doxa WASM heap capacity 36 MiB are different metrics and must not be directly compared as physical RAM. Both sessions returned near their respective baselines; no leak-free guarantee.

## Limitations and interpretation

- Single device, one session per engine, fixed order, differing browser process lifetimes, starting PSS and system swap conditions. A baseline-adjusted difference is not proof of engine-exclusive memory savings. Browser absolute workload PSS is nearly equal.
- PSS covers matching Chrome processes, not exact engine memory. Summed RSS can double count shared pages. Sampling misses transient peaks; no instantaneous peak claim. ADB measurement overhead can affect results.
- No independent clock-offset measurement; phase selection uses recorded UTC times. Three baseline points are sparse.
- Synthetic fixtures only, no full scanner/PDF pipeline, OCR, energy, or 2 GB / 6 GB competitive validation. No universal superiority claim.
- Reduced public JSON retains all 70 aggregate memory samples and all measured and warmup timing values (rounded to 0.1 ms), not full original reports or per-process details. Source logs remain local.

## Engineering direction and next benchmark work

Keep CUPE's cooperative, dependency-free production path. Use this focused study as a baseline for controlled regression tests, not a leaderboard. Next CBS work: strengthen reproducible benchmark reporting and independent correctness coverage; evaluate candidate integer auxiliary arrays and other exact optimizations against the frozen baseline. Preserve pixel parity and memory/cancellation behavior. End-to-end scanner/PDF comparisons require equivalent pipelines and matched fixtures; defer until implemented. Additional competitors need explicit approval. No production performance target is claimed achieved by these results.

Main and Chirag's Toolbox remain unchanged.
