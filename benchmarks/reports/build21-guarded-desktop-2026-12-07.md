# Build 2.1 guarded squared threshold — desktop (2026-12-07 IST)

[CI #1](https://github.com/BABACHURAN/CUPE/actions/runs/47714797897) · [Full benchmark JSON artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47714797897/artifacts/16014178699) · [Summary JSON](build21-guarded-desktop-2026-12-07.json).

The candidate uses conservative squared-threshold dispatch for R in [64,256], with original arithmetic near ambiguous boundaries and for all other R. Float64 buffers and scheduling unchanged. No quality tolerance. A separate test-only correction fixes the previously erroneous scratch budget. Regression CI #166 passed on Node 22/24, including the 10,368-case image matrix (21,621,888 pixels), 2,825,317 two-point boundary checks and 55,473 engineered boundary checks. The benchmark also passed npm test before timing. This is tested parity, not exhaustive proof across all inputs.

Node 24 hosted CI, shadowed seed 42, radius 15, k=.2, R=128, 2 warmups and 16 alternating measured pairs per comparison. Frozen alpha.3 source blob c512c5d43892a06e51851b24bdb4cf94d772b08e. Pinned verified Doxa WASM. Matched CUPE cooperative scheduling. Timing includes runtime, output allocation and Doxa copies/cleanup; excludes fixture, runtime construction, module init and parity.

| Resolution | Baseline | Baseline median / best / IQR ms | Guarded median / best / IQR ms | Paired baseline / guarded median | Ratio min–max | Ratio IQR |
|---|---|---|---|---:|---|---:|
| 1000×1000 | alpha3 | 9.36 / 9.26 / 0.16 | 7.70 / 7.59 / 0.23 | 1.218× | 1.022–1.587 | 0.023 |
| 1000×1000 | doxa | 5.69 / 5.08 / 1.20 | 7.72 / 7.16 / 0.93 | 0.728× | 0.703–1.842 | 0.069 |
| 1500×2000 | alpha3 | 26.62 / 26.49 / 1.16 | 21.48 / 21.27 / 1.21 | 1.238× | 1.135–1.278 | 0.015 |
| 1500×2000 | doxa | 15.52 / 15.32 / 1.12 | 21.49 / 21.34 / 0.50 | 0.723× | 0.714–1.007 | 0.022 |
| 3072×4080 | alpha3 | 114.13 / 112.17 / 4.87 | 91.40 / 90.61 / 3.26 | 1.247× | 1.184–1.364 | 0.034 |
| 3072×4080 | doxa | 65.55 / 63.93 / 4.40 | 98.12 / 97.29 / 4.27 | 0.661× | 0.629–0.704 | 0.018 |

All 192 measured calls completed, zero mismatches over 529,080,320 pixel comparisons. All 48 measured alpha.3 pairs favor guarded (minimum ratio >1). Median paired gains exceed paired ratio IQR in this session. Note speedup is throughput ratio; elapsed-time reduction is smaller (about 18–20%). Doxa remains faster by median paired ratio. Guarded timings differ between the separately ordered comparison configurations; do not compare across sessions as though paired.

Decision: candidate merits physical Android validation; do not promote yet. One hosted session, fixed configuration order, synthetic fixture, no actual browser PSS, no 2GB or other hardware, no Toolbox or full scanner/PDF pipeline. No universal performance claims. Main and Toolbox unchanged.
