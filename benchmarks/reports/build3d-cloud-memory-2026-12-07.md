# Build 3 cloud memory and first-use diagnostic — 2026-12-07

[CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47725042906) succeeded; [six raw JSON reports](https://github.com/BABACHURAN/CUPE/actions/runs/47725042906/artifacts/16019546293). Artifact SHA256 ce4619d8343ae5e7650a07a98d8a4ebb5bac906efe0b979437c3e3bd526326e2. Source revision fd5e1b4fa6fbe0b6298604b8511c36e34c3ef379. Values below derived from verified CI log summaries, not an independent inspection of the artifact bytes.

Linux headless Chrome, separate browser profiles, forward/reverse order, 3072×4080 synthetic shadowed fixture, radius 15, k .2, R 128, 64 MiB tracked budget. Idle includes imported modules and fixture/mask; three seconds idle and cooldown; first operation, seven additional warmups and 16 measured operations. Approximately 100 ms sampling of Chrome descendant processes using /proc smaps_rollup. All six sessions passed fixture hash, synthetic ink and 12 MiB tracked allocation checks. Not an independent pixel-by-pixel cross-engine comparison.

| Engine | Session | First operation ms | Warm median ms | Idle PSS MiB | Work median PSS MiB | Work sampled max PSS MiB | Median increase MiB | Sampled max increase MiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| alpha3 | 1 | 170.20 | 132.45 | 435.77 | 503.47 | 540.26 | 67.69 | 104.49 |
| build21 | 1 | 140.60 | 101.75 | 469.34 | 517.74 | 553.81 | 48.40 | 84.48 |
| build3 | 1 | 124.10 | 111.75 | 468.39 | 508.28 | 544.76 | 39.88 | 76.36 |
| build3 | 2 | 112.90 | 111.35 | 470.04 | 519.20 | 556.29 | 49.16 | 86.25 |
| build21 | 2 | 116.10 | 102.00 | 469.97 | 516.68 | 551.33 | 46.71 | 81.36 |
| alpha3 | 2 | 137.80 | 133.10 | 468.92 | 515.69 | 548.68 | 46.77 | 79.76 |

## Interpretation
Build 3 has a lower first-operation time than both other engines in these two sessions. Warm median is lower than Alpha.3 but higher than Build 2.1 in both isolated-process sessions. This differs from balanced same-worker warm diagnostics; context and sampling differ, so the result cannot be dismissed or treated as a controlled kernel-only ranking.

Build 3's median PSS increase is lower than both comparators in session 1, but higher in session 2. Absolute workload maxima are similar. No consistent memory reduction or no-regression claim follows. Several idle/cooldown/warmup samples were incomplete and excluded; all measured-phase samples were complete. Idle baselines vary and some are unstable (large idle IQR); browser startup/background work and GC may influence results. PSS includes the entire observed browser process tree, not just CUPE; RSS can double-count shared pages. Sampled maximum is not instantaneous peak; sampling and scoring perturb timing. Only two first-use observations per engine, after imports/fixture creation, not full cold app launch. No Android physical RAM or 2 GB device certification.

## Release decision
Cloud memory test complete; evidence mixed rather than a passed no-regression gate. Keep Alpha.3 published. Investigate isolated-worker warm regression versus Build 2.1, repeat memory test with stabilized baseline, and validate Android cold-start and PSS before Alpha.4 promotion.
