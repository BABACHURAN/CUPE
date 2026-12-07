# CUPE v0.2.0-alpha.4 — release evidence and benchmark report

**Status:** published experimental prerelease, 7 December 2026. Not a production-ready universal engine. Binary document scanner only. [GitHub release](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.4) · [Scan Lab](https://raw.githack.com/BABACHURAN/CUPE/v0.2.0-alpha.4/scan-lab/index.html) · [ZIP](https://github.com/BABACHURAN/CUPE/releases/download/v0.2.0-alpha.4/cupe-alpha4-scan-lab.zip).

## 1. Release identity and reproducibility

| Item | Value |
|---|---|
| Tag | v0.2.0-alpha.4 |
| Frozen release commit | 3db1a31db65f62f424170e49010cfd6cf6234cc1 |
| P32 / Y16 shared kernel Git blob | 7c4987afe7ba0e9454d53909d476151821826112 |
| Optimized PNG encoder Git blob | 01875c77ba3881f4c8e70e33ad56bf1eb714f448 |
| 4A baseline kernel Git blob | cd243092f95c59c65e2abba01eaff81159f10582 |
| ZIP bytes / SHA-256 | 28545 / d1a653846a24994d2e07b8552c7ed474c5ba0036fc86962a7d2aa4f7271b0632 |
| Chrome report bytes / SHA-256 | 10419 / 27003611ca883b01c784a8d3a4dc32bd05e331045ce2546efaae45a59282881e |
| Release CI | [47740278431](https://github.com/BABACHURAN/CUPE/actions/runs/47740278431) |
| Runtime dependencies added | 0 |

Digests above are published GitHub asset metadata, not independent downloads of the asset bytes. The published tag remains unchanged; this report is maintained on the release documentation branch after publication. Extract the ZIP, serve its root with `python3 -m http.server 8080` and open `http://localhost:8080/scan-lab/`. For source tests, check out the frozen tag and run `npm test` (Node 22 or 24); for browser CI use the workflow and `node scan-lab/chrome.mjs` with a locally served repository and Chrome. Android synthetic lab: `benchmarks/competitive/build51-browser/index.html` at the frozen tag, local or HTTPS. No remote image computation. No verified offline reload cache for the new lab.

## 2. Architecture and exactness contract

JPEG/PNG/WebP snapshot → inspect bounded header → estimate decode working set → full-resolution decode → 64-row grayscale conversion strips → shared runtime → guarded Sauvola rolling columns → packed 1-bit filter-0 PNG blocks → native DEFLATE → PNG preview/export. P32 uses 32 ms cooperative scheduling with feature-detected scheduler.yield(), MessageChannel and timer fallbacks. Y16 is the 8-bit 16 ms compatibility option, sharing the same threshold math. Both preserve the existing binary 0/255 result; no resize or automatic quality reduction. P32 must not be applied as a lossless encoding of arbitrary continuous-tone images. No crop, deskew, OCR, multi-page PDF or general PDF compressor in this release. Cancellation is cooperative during decode; lab cancels the worker during processing.

## 3. Test methodology

Android reports: Chrome 158 mobile, browser-reported 4 GiB deviceMemory and 8 logical CPUs, native scheduler backend. All nine available Android reports (six Build 5.1 synthetic and three Alpha 4 real-photo reports) were reopened and measured medians checked. Synthetic fixtures seed 42; radius 15, k .2, R 128, algorithm budget 64 MiB. Six warmups and 12/24 measured rounds, balanced six-engine order. Real scan: 1 warmup, 2/4 measured rounds, alternating comparison order; one separate Y16-only session. Timing includes threshold+PNG, not decode, previews or parity checks. Report medians and IQR (linear-interpolated quartiles); throughput gain is median of paired baseline/candidate time ratios minus one; latency reduction is 1 minus candidate/baseline median time. Never compare different CI machines as if one paired trial. Diagnostic mode is separate because instrumentation perturbs timings. Real photo has no input hash in the lab report, so source identity across sessions is not independently proven.

## 4. Synthetic Android performance

![All six variants: 12.53 MP shadowed median pipeline latency](assets/alpha4/android-large-pipeline.svg)

| Fixture | 4A + PNG ms | Build 5 ms | T32 ms | Y16 ms | Y32 ms | P32 ms | Paired gain vs Build 5 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 MP shadowed | 31.90 | 32.55 | 30.30 | 30.75 | 30.25 | 21.35 | 51.89% |
| 3 MP shadowed | 90.75 | 92.30 | 89.40 | 87.95 | 86.80 | 65.20 | 44.07% |
| 3 MP document | 93.80 | 92.70 | 89.25 | 87.25 | 87.30 | 65.00 | 45.13% |
| 12.53 MP shadowed | 392.20 | 440.80 | 379.60 | 359.15 | 361.35 | 252.65 | 73.99% |
| 12.53 MP document | 392.20 | 436.60 | 378.95 | 357.05 | 360.75 | 252.10 | 72.35% |

![Paired throughput improvement by Android fixture](assets/alpha4/android-throughput.svg)

P32 won all 84 uninstrumented measured pairs versus each frozen baseline; 42.26–42.68% median latency reduction versus Build 5 at 12.53 MP. The 50% throughput target was exceeded on large synthetic images, not a 50% latency reduction. Full session IQR, paired ratios, diagnostic results and raw file hashes: [Android Build 5.1 report](build51-android-results-2026-12-07.md).

![Diagnostic scheduler wait by variant](assets/alpha4/scheduler-wait.svg)

## 5. Real document scan (initial validation)

![Actual photo pipeline timings](assets/alpha4/real-scan-latency.svg)

| Session | Warmup / measured | 4A median ms | P32 median ms | Y16 median ms | 4A/P32 paired | Decode + grayscale ms |
|---|---:|---:|---:|---:|---:|---:|
| Compare 1 | 1/2 | 569.55 | 345.00 | — | 1.65114 | 404.70 |
| Y16 only | 1/2 | — | — | 521.75 | — | 319.10 |
| Compare 2 | 1/4 | 571.95 | 342.50 | — | 1.67327 | 341.00 |

![Individual paired real-photo throughput ratios](assets/alpha4/real-scan-rounds.svg)

P32 wins all 6 measured pairs, 65.11–67.33% paired throughput gain and 39.43–40.12% median latency reduction against 4A. P32 measured range 338.3–348.7 ms; warmups 357.9 and 420.8 ms. For compare 2, adding the separately measured decode/grayscale stage to each median gives 912.95 versus 683.50 ms (25.13% illustrative combined latency reduction); not a direct end-to-end measurement. Y16 is not a same-session paired result. Source dimensions 3072×4080, encoded JPEG size 2,650,836 bytes. The received attachments are identical resized WebP RGB images (despite .png filenames), not original PNG files; no independent full-resolution attachment parity claim. Readable handwriting but visible speckling outside page and faint/broken fine strokes. No original color image provided for comparison. [Full real-photo report](alpha4-real-scan-android-2026-12-07.md).

## 6. PNG compression and memory

![PNG output-size reduction varies with image content](assets/alpha4/png-reduction.svg)

| Fixture | 8-bit PNG bytes | P32 PNG bytes | Reduction |
|---|---:|---:|---:|
| 1 MP synthetic | 8040 | 1257 | 84.37% |
| 3 MP synthetic | 21278 | 3733 | 82.46% |
| 12.53 MP synthetic | 66407 | 11561 | 82.59% |
| 12.53 MP real photo | 283460 | 206169 | 27.27% |

![Explicit pipeline allocation comparison; not physical RAM](assets/alpha4/tracked-allocation.svg)

At 12.53 MP: 4A+PNG 12,598,293 B; 4E 116,757 B; Build 5/Y16 113,685 B; P32 117,674 B. P32 uses 114.92 KiB tracked and reduces these allocations by 99.07% versus 4A. It uses 3,989 more tracked bytes than Build 5. Includes one staging block and columns (plus packing row for P32); excludes full grayscale input, retained PNG, native queues, GC and other overhead. The real-photo decode estimate 121,737,940 bytes (~116.1 MiB) is a policy estimate, not observed RAM.

![Historical Build 5 sampled browser memory; not P32](assets/alpha4/prior-build5-physical-ram.svg)

Earlier Build 5 versus 4A isolated Linux Chrome: 8 fresh profiles, 4 pairs, 24 measured operations/session, nominal 100 ms sampling. Median absolute peak PSS 544.29 vs 529.70 MiB; median increment above idle 79.74 vs 64.97 MiB (18.52% reduction). Four pairs favored Build 5; these are not Alpha 4 or Android measurements. [Physical memory report](build5-browser-ram-2026-12-07.md).

### Post-release Android physical memory and sustained workload

![Measured Android PSS by phase](assets/alpha4/android-physical-pss.svg)

| Metric | 4A | P32 |
|---|---:|---:|
| Idle median PSS (MiB) | 335.44 | 395.13 |
| Active median PSS (MiB) | 355.85 | 358.32 |
| Sampled active maximum PSS (MiB) | 366.05 | 371.04 |
| Cooldown median PSS (MiB) | 334.57 | 283.46 |
| Warm median pipeline time (ms) | 420.90 | 256.50 |
| 100-operation workload duration (s) | 44.240 | 26.169 |

![100-operation workload durations](assets/alpha4/android-ram-workload.svg)

Both engines completed 100 operations on the same synthetic input; the final decoded hashes matched. P32 reduced workload time by 40.85%. These were separate fixed-order sessions, not paired randomized trials. PSS measurements do **not** establish a P32 physical RAM advantage: starting PSS differed by 59.69 MiB, with few samples and approximately four-second sampling windows. This is a preliminary physical memory study, not 2 GB device validation. [Full Android physical memory report](alpha4-android-physical-ram-2026-12-07.md).

## 7. Cloud speed, correctness and compatibility

![Linux Chrome same-session pipeline medians](assets/alpha4/cloud-latency.svg)

Linux 12.53 MP P32 median 74.95/75.10 ms across two sessions versus 105.50/105.75 ms Build 5. On 3 MP synthetic noise, 46.30 vs 243.00 ms; paired throughput 5.226×, specific to that cloud fixture. [Full cloud table](build51-cloud-results-2026-12-07.md).

| Evidence set | Verified comparison count | Mismatches |
|---|---:|---:|
| Build 5.1 Node independent reference (one suite) | 1,297,200 | 0 |
| Build 5.1 Linux Chrome measured incl. diagnostic | 2,856,076,800 | 0 |
| Build 5.1 Android synthetic measured incl. diagnostic | 3,608,102,400 | 0 |
| Alpha 4 Android real-photo measured | 75,202,560 | 0 |
| Toolbox PDF embedded-image parity | 56,393,814 | 0 |
| Native Chrome odd-width decode (separate) | 129,387 | 0 |

These are distinct test scopes, not a claim of unique pixels or universal correctness. Node 24 release CI logged 64 tests passed, 0 failed; Node 22 job passed too. CRC/zlib validation, all 256 byte patterns, odd widths, cancellation/retry, memory-budget boundaries and browser lab tests passed. Android single-engine Y16 has no parity count. No raw user image or raw private telemetry is committed.

![Packed PNG and existing pdf-lib output sizes](assets/alpha4/pdf-compatibility.svg)

Existing Toolbox pdf-lib pinned asset accepted all eight single-page cases with exact decoded pixels and correct dimensions. It expands packed samples to 8-bit DeviceRGB: 37,601,280 inflated image bytes at 12.53 MP, not measured RAM. Final PDF size essentially unchanged despite smaller PNG. [PDF compatibility evidence](build51-pdf-compat-results-2026-12-07.md). Direct packed PDF embedding is the next experiment, not yet implemented.

## 8. Acceptance and roadmap

| Gate | Status |
|---|---|
| Sub-400 ms median 12.53 MP binary pipeline | Passed on tested Android fixtures and one apparent real photo |
| 50% paired throughput gain vs Build 5 at 12.53 MP | Passed synthetic test |
| Under 128 KiB tracked pipeline working allocation | Passed at tested 12.53 MP |
| Exact decoded pixels | Passed tested comparisons |
| No new runtime dependencies | Passed |
| Existing single-page PDF compatibility | Passed synthetic cases |
| Release CI / downloadable package | Passed and published |
| Independent real-photo source hash and original attachment parity | Pending |
| Diverse printed/handwritten, low-light and noisy real photos | Pending |
| 100-operation sustained Android workload | Both engines completed; final decoded hashes match |
| P32 physical Android RAM advantage | Preliminary measurement complete; inconclusive |
| 2 GB devices | Pending |
| Offline reload verification on phone | Pending |
| Multi-page, camera-to-PDF, direct binary embedding | Pending |
| Toolbox production integration | Not authorized / not performed |

Next: direct 1-bit DeviceGray PDF embedding with existing library fallback; measure actual PDF sizes, rendering parity, page geometry, memory and multi-page behavior; then general PDF processing. No engine code changes to main or Toolbox; existing tag unchanged. Retain exact scanning mode; optional cleanup must be separately selected.

## 9. Research and report index

- [Build 4A kernel research](build4a-hybrid-2026-12-07.md)
- [Build 4C–4E comparison](build4ce-results-2026-12-07.md)
- [Build 4E Android results](build4ce-android-12mp-2026-12-07.md)
- [Build 5 cloud](build5-block-stream-results-2026-12-07.md) / [Android](build5-android-results-2026-12-07.md) / [physical memory](build5-browser-ram-2026-12-07.md)
- [Build 5.1 research plan and standards links](build51-research-plan.md)
- [Build 5.1 Android](build51-android-results-2026-12-07.md) / [cloud](build51-cloud-results-2026-12-07.md) / [PDF compatibility](build51-pdf-compat-results-2026-12-07.md)
- [Alpha 4 real photo](alpha4-real-scan-android-2026-12-07.md)
- [Alpha 4 Android physical RAM and sustained workload](alpha4-android-physical-ram-2026-12-07.md)
- [Release notes](../../docs/releases/v0.2.0-alpha.4.md)

## 10. Provenance

All six synthetic Android raw file SHA-256 values are listed in the [Build 5.1 report](build51-android-results-2026-12-07.md); rechecked from uploaded files. Real scan raw-report SHA-256 values:

- cupe-alpha4-scan-3072x4080-1796613012247.json: 4366d9b57c2f4970cf9af32120bfa146ba4691166490a364154c233ef8d5a15f
- cupe-alpha4-scan-3072x4080-1796613027276.json: 402d7bafb00b6aca6c46d0d5610e8631638d119363a8f8945fe44e5b370422ca
- cupe-alpha4-scan-3072x4080-1796613066682.json: 45d0f47e7354edde2625af9537a3e9d5c5f72ee459adbd465560ac624e14fc26

Raw reports remain in chat; graphs are derived from numerical summaries, with real-photo per-round values in the companion CSV. Linux CI logs and release artifacts are linked in individual reports. Published assets' metadata was confirmed; artifact contents not independently downloaded.
