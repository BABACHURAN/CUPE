**[Open CUPE Research Labs](https://babachuran.github.io/CUPE/labs/)** · [PDF Compression Lab (Build 7.3)](https://babachuran.github.io/CUPE/labs/android-engine-b7/) · [Document Scanner Lab](https://babachuran.github.io/CUPE/labs/combined/src/core/experimental/scanner/) · [Batch Image Resize](https://babachuran.github.io/CUPE/labs/image-resize/)

Versioned research labs are separate from the stable engine and production Toolbox.

**Licence:** CUPE is MIT (root LICENSE), except `labs/android-engine-b7/`, which bundles MuPDF 1.26.12 under AGPL-3.0-or-later with its own LICENSE, NOTICE and corresponding source. See THIRD_PARTY_NOTICES.md.



# CUPE™ — Chirag's Unified Processing Engine

Lightweight, offline-first unified document and image processing engine optimized for low-end hardware, with modular architecture and benchmark-driven development.

**Latest experimental prerelease: [v0.2.0-alpha.5 — Packed PDF Engine](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.5)**

[Alpha 5 release description](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.5) · [Alpha 5 source ZIP](https://github.com/BABACHURAN/CUPE/archive/refs/tags/v0.2.0-alpha.5.zip) · [Alpha 5 benchmark evidence](benchmarks/reports/alpha5-build1-android-validation-2026-12-07.md)

**Previous prerelease: Alpha 4 — binary scanner**

[Try Alpha 4 Scan Lab](https://babachuran.github.io/CUPE/scan-lab/) · [Standalone ZIP](https://github.com/BABACHURAN/CUPE/releases/download/v0.2.0-alpha.4/cupe-alpha4-scan-lab.zip) · [Alpha 4 release notes](docs/releases/v0.2.0-alpha.4.md) · [Published prerelease](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.4) · [Benchmark graphs & complete evidence](benchmarks/reports/alpha4-release-report.md)

Alpha 4 scanner research is now integrated into `main` through [PR #4](https://github.com/BABACHURAN/CUPE/pull/4). The frozen release tag remains unchanged. P32 uses guarded rolling Sauvola thresholding, cooperative browser scheduling and bounded 1-bit PNG blocks; Y16 provides an 8-bit compatibility option. Both are experimental. The proposed unified architecture below is not fully implemented. No Toolbox production integration.

Target: Android devices with 4 GB RAM or more. Parent: [Chirag's Toolbox](https://github.com/BABACHURAN/chirags-toolbox).

## Alpha 5 — packed binary PDF

**Published experimental source prerelease: v0.2.0-alpha.5 (7 December 2026).** Integrated into main via [PR #5](https://github.com/BABACHURAN/CUPE/pull/5). Alpha 5 reuses the frozen P32 encoder's compressed image data in 1-bit grayscale PDF 1.4 without RGB expansion. No new writer runtime dependency. Scope: trusted internal binary PNGs only.

| Android workload | Toolbox baseline | Alpha 5 packed |
|---|---:|---:|
| 3 × 12.53 MP synthetic pages, median PDF Blob time | 4251.70 ms | 23.60 ms |
| Same workload, median file size | 393382 B | 36393 B |
| Sustained single-page materialized PDF median | 1806.40 ms | 23.50 ms |
| Sustained deadline misses | 8/30 | 0/30 |

Up to **180.16× median PDF embedding speed ratio**, not full scan acceleration. Eight further Android validation sessions completed 254 pages with **1,359,442,560 repeated binary sample comparisons and zero reported mismatches**. A 100-page 3 MP synthetic document materialized in 660.7 ms after scanning/preparation; 50-page 12.53 MP synthetic document in 481.5 ms. Verification and disk writing excluded. Independent cloud small-fixture stress tests passed through 100 pages.

![Android PDF embedding latency](benchmarks/reports/assets/alpha5/android-pdf-speed.svg)

![Android multipage materialization](benchmarks/reports/assets/alpha5/android-validation-scaling.svg)

Observed Android active median PSS was 346.36 versus 265.18 MiB, but idle baselines differed substantially: **no confirmed physical RAM savings**. Four real-photo pages reviewed; some faint graph markings and background noise remain. No general PDF compression in this prerelease or Toolbox production integration.

[Published release notes](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.5) · [Android performance and RAM](benchmarks/reports/alpha5-build1-android-results-2026-12-07.md) · [Android final validation](benchmarks/reports/alpha5-build1-android-validation-2026-12-07.md) · [Cloud comparison](benchmarks/reports/alpha5-build1-cloud-results.json) · [Independent multipage CI evidence](benchmarks/reports/alpha5-build1-stress-ci-results.md) · [Research lab source](benchmarks/packed-pdf/validation.html)

## Alpha 4 benchmark highlights

Tested on a 4 GiB browser-reported Android device. Results are specific to the tested 12.53 MP binary-scanning workloads, not general PDF processing.

| Metric | 4A baseline | Alpha 4 P32 |
|---|---:|---:|
| Real-photo pipeline median (extended comparison) | 571.95 ms | 342.50 ms |
| Synthetic workload, 100 operations | 44.240 s | 26.169 s |
| Tracked pipeline allocation | 12.01 MiB | 114.92 KiB |
| Real-photo output PNG | 283,460 B | 206,169 B |
| Sampled active median browser PSS | 355.85 MiB | 358.32 MiB |

Real-photo paired throughput improved 67.33% in the extended session; median latency fell 40.12%. The 99.07% tracked-allocation reduction is **not a physical RAM saving**. Preliminary Android PSS testing is inconclusive because idle browser memory differed and sampling was slow. Both sustained workloads completed, with matching final decoded hashes. No new runtime dependencies. Initial real-photo parity and synthetic single-page PDF embedding tests passed. Existing PDF embedding expands packed samples to RGB.

![Real-photo scanning pipeline latency](benchmarks/reports/assets/alpha4/real-scan-latency.svg)

![Tracked pipeline allocation](benchmarks/reports/assets/alpha4/tracked-allocation.svg)

All six real-photo paired comparisons passed exact decoded binary pixel checks. This does not imply lossless preservation of arbitrary color images. Wider real-photo validation remains outstanding.

[Complete release evidence](benchmarks/reports/alpha4-release-report.md) · [Real-photo results](benchmarks/reports/alpha4-real-scan-android-2026-12-07.md) · [Android synthetic results](benchmarks/reports/build51-android-results-2026-12-07.md) · [Full Android RAM report](benchmarks/reports/alpha4-android-physical-ram-2026-12-07.md) · [Cloud results](benchmarks/reports/build51-cloud-results-2026-12-07.md) · [PDF compatibility](benchmarks/reports/build51-pdf-compat-results-2026-12-07.md) · [Release CI](https://github.com/BABACHURAN/CUPE/actions/runs/47740278431)

## Current scope and next milestone

Current scope: shared runtime, image preparation, binary scanning, PNG encoding, experimental packed binary PDF embedding, and Build 7 PDF compression lab (lossless Standard/Maximum, lossy Balanced/Extreme). Next priority: lab UI redesign, broader device and large-file validation, audit benchmark ZIP redistribution notices, and design a safe integration fallback. Production Toolbox integration remains future work and requires approval.

## Architecture & workflow

<p align="center">
  <img src="docs/assets/cupe-architecture.svg" alt="CUPE public API, shared core, lazy module loader, processing engines and output" width="600">
</p>

The diagram represents the proposed standalone engine architecture, not implemented functionality.

[Core Chip logo](docs/assets/cupe-logo.svg) · [Original workflow diagram](docs/assets/workflow.svg)

[Architecture specification](docs/architecture.md) · [Benchmark protocol](docs/benchmark-protocol.md) · [Development roadmap](docs/roadmap.md)

## Principles
- Minimal dependencies, lazy modules, memory-bounded processing.
- Explicit quality settings, cancellation and cleanup.
- Reproducible baseline versus experimental benchmarks.
- No Toolbox changes without approval.

## Confirmed future tools
Extract Embedded Images; Batch Image Resizer; Image Format Converter; Word to PDF; PowerPoint to PDF; Invoice & Receipt Generator; CSV / Excel Converter; ZIP Extractor & Creator; PDF OCR (searchable PDF); Fun Photo Booth; Image Upscaler; Graph & Chart Generator.

## Foundation
Foundation development has started. [Core specification](docs/core-specification.md) · [Playground source](playground/index.html). Initial runtime, synthetic benchmark runner and unit tests are committed. Run `npm test` locally; serve the repository with `npm run serve` and open `/playground/`. [Open CUPE Lab](https://babachuran.github.io/CUPE/playground/). Initial Android smoke test succeeded. Resource-profile dashboard, synthetic worker tasks, JSON export and offline shell caching are committed but not yet validated on-device. See the Alpha 4 release notes for measured experimental scanner results and outstanding validation gates. No production integration yet.
[Open CUPE Image Lab](https://babachuran.github.io/CUPE/image-lab/)

## License and branding

CUPE software is licensed under the [MIT License](LICENSE). Copyright © 2026 Chirag (BABACHURAN).

CUPE™ branding is subject to the separate [branding policy](BRANDING.md). See [copyright](COPYRIGHT.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

Official assets: [logo](docs/assets/cupe-logo.svg) · [banner](docs/assets/cupe-banner.svg) · [wordmark](docs/assets/cupe-wordmark.svg) · [favicon](docs/assets/favicon.svg).

## Changelog

### Latest lab work — 17 December 2026

Phone acceptance confirmed on POCO M5: scanner live boundary preview, multi-page scan to PDF, and Build 7 Balanced (79.30% smaller, 8.7 s) with the first Core integration — transport bytes reserved through a Core budget and reported as `coreBudget` (tracked bytes, not RAM). Scanner multi-page pages are now also reserved through a Core budget lease per page. **Batch Image Resize** (Phase 4) resizes many photos locally, one at a time under a Core budget; first laptop run: 5 images, 4271 KB → 1216 KB (72% smaller), budget peak 7.5 MiB. Scan-to-PDF quality chain raised (capture 2560 px q95, JPG q92, PDF default High). Main lab is phase-wise: Phase 1 PDF Compression, Phase 2 Document Scanner, Phase 3 Core API, Phase 4 Image Processing, then Research & benchmarks.

### Lab work — 13 December 2026

**Build 7.3 PDF Compression Lab** (MuPDF WASM worker, OPFS staged output, reopen verification):

| Mode | Behaviour | POCO M5 result, 12,820,458 B 8-page scan |
|---|---|---:|
| Standard / Maximum | Lossless structural rewrite | 12,817,919 B (0.02% smaller) |
| Balanced | JPEG quality 72, long side capped at 1754 px | 2,653,414 B (79.3% smaller, text readable) |
| Extreme | JPEG quality 55, long side capped at 1240 px | 1,001,691 B (92.2% smaller, text readable) |

Balanced/Extreme are lossy by explicit user choice; an image stream is replaced only when at least 5% smaller, and masks/SMask/non-8bpc images are untouched. Phase timing and I/O counters in every JSON report identified FileReaderSync reads as the bottleneck (readMs 11.4 s of 13.2 s); 1 MiB range-LRU blocks, 8-block cache and a 16 MiB whole-buffer path followed. Physical RAM is not measured; `navigator.deviceMemory` is a hint, not RAM.

**Scanner R17:** illumination normalisation before smart-crop gradient voting plus rejection diagnostics; R15/R16 parity proven byte-identical on synthetic fixtures. **Core experimental:** first automated tests for budget/scheduler, buffer pool, temp store, candidate vault and worker pool; twin-file (.js/.mjs, hosted/source) sync guard. No stable release, no market-leadership claim, no Toolbox production integration.


### Compression research snapshots — 8 December 2026

**V5.9 R2 (Alpha 6 research series)** remains the latest published research snapshot; it is not a stable engine release. Labs: [V5.9 R2 General PDF](https://babachuran.github.io/CUPE/labs/alpha6-v59-r2/benchmarks/real-pdf-v59-general/) · [V5.9 R2 Large PDF](https://babachuran.github.io/CUPE/labs/alpha6-v59-r2/benchmarks/real-pdf-v59/) · [V5.4 General PDF](https://babachuran.github.io/CUPE/labs/alpha6-v59-r1/benchmarks/real-pdf-v54/) · [V5.2 Embedded Images](https://babachuran.github.io/CUPE/labs/alpha6-real-v52/benchmarks/real-pdf-v52/). Evidence: [V5.2 CI](https://github.com/BABACHURAN/CUPE/actions/runs/48024156065) · [V5.4 CI](https://github.com/BABACHURAN/CUPE/actions/runs/48043585756) · [V5.6–V5.9 tournament](https://github.com/BABACHURAN/CUPE/actions/runs/48057493625) · [R2 validation](https://github.com/BABACHURAN/CUPE/actions/runs/48059118741). V6.0 unified integration remains under validation; no stable release. Device target: Android 4 GB RAM or more.

<p align="center">
  <img src="docs/assets/cupe-banner.svg" alt="CUPE™ — Chirag's Unified Processing Engine" width="900">
</p>
