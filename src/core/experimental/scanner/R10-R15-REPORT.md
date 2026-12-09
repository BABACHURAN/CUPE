# CUPE R10–R15 experimental scanner evidence
9 December 2026. Node v22.16.0. Synthetic rasters only. This report publishes the previously interrupted R10–R13 evidence and new R14–R15 experiments. No main/Muse/Toolbox edits.

## R10: P32 integration
The exact P32 functions were extracted from the pinned original source for the local runner (not a full checkout); source extract checksums were verified. The original PNG encoder is unchanged. Two test runs of the same 36-cell matrix exist; the final rerun after the logical input view fix is authoritative for the table and p32-final-results.csv. A previous chat summary used the initial run (12.53 MP 233.05/229.18/295.37 ms), not the final rerun. Do not pool these timings. Final 36/36 complete, 82,778,586 decoded pixels compared between original and integrated routes, zero mismatches. Both additional P32 regression tests passed: Buffer subview snapshot and invalid input/admission/cancellation. Fresh Node subprocess per cell, 3 repeats, same deterministic seed; timing excludes parity reference. Original tracks explicit scratch/block bytes; R6 tracks estimates and reserved partitions; they are not directly comparable. Peak process RSS includes runtime and input.

| Input | Original ms | Direct ms | Worker ms |
|---|---:|---:|---:|
| 31x17 | 12.176 | 18.446 | 61.201 |
| 512x512 | 27.143 | 29.898 | 86.794 |
| 1000x1000 | 62.644 | 72.216 | 127.015 |
| 3072x4080 | 175.290 | 184.967 | 231.269 |

12.53 MP median maximum RSS: 55.48/55.54/80.20 MiB. No speed win claimed. R9 policy still provisional; worker isolation preferred for UI, direct for explicitly allowed background processing. Actual adaptive crossover not calibrated.

## R11: isolated WASM probe
Clang 17, C source, not Rust. Rust compiler unavailable. Exact output parity for all 15 cells, 9 repetitions each after 5 warmups. At 12.53 MP, JS 10.204 ms, scalar resident 3.803 ms, scalar including copies 5.180 ms, SIMD-enabled resident 4.171 ms, SIMD including copies 6.086 ms. Scalar copy path ~1.97x faster than JS for packing alone. WASM linear memory 14,221,312 bytes; scalar module 944 bytes, SIMD-enabled 4039 bytes. Reconstructed compiler command below produces slightly different binary sizes (942/4037 bytes); original binaries retained in downloadable local archive, not committed. No end-to-end Rust or scanner improvement claim. Keep JS default.

## R12/R13 geometry
32 synthetic classification cases at 640x480 and 3072x2304, 3 repeats, 16/16 positives proposed and 16/16 negatives rejected. Initial calibration rejected 3 valid cases; final widened edge support and held-out fixtures passed. Maximum observed corner error 13.583/800 = 1.70% diagonal; not a real-camera accuracy claim. Warp identity for 49,152 grayscale pixels and 768 RGB pixels; projective corner mapping, linear gradient interpolation (max error 0), invalid quad and budget rejection, cancellation after first band all passed. Grayscale warp median 41.223 ms at 1 MP and 488.251 ms at 12.53 MP; output block 262,000/261,120 bytes. Input and native allocations excluded. Detector assumes brighter page against darker surroundings, rejects clipped/ambiguous/low-contrast cases, not a generic document classifier. Require human confirmation.

## R14 filter quality and performance
Local 90th-percentile tile illumination estimates, interpolated gains clamped to 0.85–2; no hidden thresholding or downsampling. Fine Text adds contrast; Magic Color scales RGB channels together and retains alpha, but clipping can alter chroma. Dark or heavily printed areas and transparent images are not validated. Synthetic quality checks: background brightness range Original 76, Magic Color 23, Grayscale 23, Fine Text 31; faint-mark contrast 34.4, 41.8, 41.8, 55.8; ink contrast 133.2, 161, 161, 217.2. These are controlled pixel statistics, not OCR accuracy or general quality ratings. Identity, alpha, channel ordering, budget rejection, invalid input, cancellation and deterministic hashes passed. 24 runs over 4 modes x 2 sizes x 3 repeats. Max explicit filter field+one band 274,432 bytes at 12.53 MP. Excludes source, retained output, JS objects and native memory. Median 12.53 MP: Original 288.105 ms; Magic Color 909.174; Grayscale 661.207; Fine Text 666.640. Hashing included.

## R15 combined scanner
JPEG/PNG file selection, bounded-size preview, manual corner editing and confirmation, five filters, worker processing, cancel by termination after native decode, PNG export and downloadable JSON. The browser lab is authored and syntax checked, NOT browser validated: Playwright Chromium navigation to localhost returned net::ERR_BLOCKED_BY_ADMINISTRATOR. No attempt to evade policy. Native decode cannot be cancelled and is serialized; no service worker/offline reload, live camera workflow, multipage/PDF export or JPEG output. Local processing only. Lab adapter invokes P32 budget wrapper and geometry/filter modules in a dedicated worker; it does NOT run all stages through R6 scheduler/pools yet. Full source and cropped raster retained; no zero-copy claim. 16 Mi-pixel source admission cap, encoded 32 MiB cap, 192 MiB estimated raster admission; actual canvas/native/worker RAM can exceed estimates.

30/30 fresh Node subprocess jobs, 3 repeats, 5 modes, two input sizes, synthetic known crop. Candidate detection checked separately; ground-truth crop supplied to processing, not detector's suggested corners. Original exact crop pixels checked, all output hashes stable, P32 PNG width checked; earlier R10 decoded parity is separate. Pre-abort, confirmation and budget rejection passed. Timing below includes crop and filtering, P32 encoding only; other modes return raw rasters, browser PNG encoding excluded. RSS is process maximum, not a browser or Android measurement.

| Mode | 1 MP ms | 12.53 MP ms | 12.53 MP peak RSS MiB |
|---|---:|---:|---:|
| Original | 115.870 | 1074.975 | 177.85 |
| Magic Color | 167.807 | 1260.001 | 160.93 |
| Enhanced grayscale | 136.562 | 1004.868 | 139.05 |
| Fine Text | 144.784 | 1047.917 | 139.13 |
| P32 | 137.582 | 868.845 | 144.96 |

Output dimensions 800x800 and 2457x3264, respectively. High RSS is a reason to optimize the full-raster copies before release. No physical-device or competitor claim.

## Reproduction
From root of research/cupe-core checkout, Node 22+:
```sh
node --test src/core/experimental/p32-validation.test.mjs
node src/core/experimental/p32-tournament.mjs p32-results.jsonl
cd src/core/experimental/scanner
node geometry-bench.mjs
node filter-bench.mjs
node scanner-bench.mjs scanner-1mp.jsonl 1000 1000
node scanner-bench.mjs scanner-12mp.jsonl 3072 4080
clang --target=wasm32 -O3 -nostdlib -Wl,--no-entry -Wl,--export=pack_rows -Wl,--export=__heap_base -Wl,--export-memory pack-probe.c -o pack-scalar.wasm
clang --target=wasm32 -O3 -msimd128 -nostdlib -Wl,--no-entry -Wl,--export=pack_rows -Wl,--export=__heap_base -Wl,--export-memory pack-probe.c -o pack-simd.wasm
node wasm-probe.mjs
```
Return to repository root and serve using python3 -m http.server 8080; open http://localhost:8080/src/core/experimental/scanner/scanner-lab.html in a browser. CSV files are measured summaries (rounded timing columns); full local JSON/JSONL, original WASM binaries and test logs are supplied as a separate downloadable evidence archive. No deployment to main. Gates: browser UI smoke, real photo quality, physical Android PSS, R6 integration for remaining scanner stages, lower memory and offline reload.
