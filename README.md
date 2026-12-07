<p align="center">
  <img src="docs/assets/cupe-banner.svg" alt="CUPE™ — Chirag's Unified Processing Engine" width="900">
</p>

# CUPE™ — Chirag's Unified Processing Engine

Lightweight, offline-first unified document and image processing engine optimized for low-end hardware, with modular architecture and benchmark-driven development.

**Latest experimental release: [v0.2.0-alpha.4 — binary scanner](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.4)**

[Try Alpha 4 Scan Lab](https://raw.githack.com/BABACHURAN/CUPE/v0.2.0-alpha.4/scan-lab/index.html) · [Standalone ZIP](https://github.com/BABACHURAN/CUPE/releases/download/v0.2.0-alpha.4/cupe-alpha4-scan-lab.zip) · [Complete benchmark report](https://github.com/BABACHURAN/CUPE/blob/release-alpha4-scan-lab/benchmarks/reports/alpha4-release-report.md)

Alpha 4 is published as a prerelease on its dedicated release branch and frozen tag. The default branch remains the earlier foundation/Alpha 3 code line; checking out main does not install Alpha 4. Toolbox production is unchanged.

## Alpha 4 — measured performance

P32 uses guarded rolling Sauvola thresholding, cooperative browser scheduling and bounded 1-bit PNG blocks; Y16 provides an 8-bit compatibility option. No new runtime dependencies. Exact binary output, not lossless preservation of arbitrary color images.

| 12.53 MP Android workload | 4A baseline | Alpha 4 P32 |
|---|---:|---:|
| Real-photo pipeline median (extended comparison) | 571.95 ms | 342.50 ms |
| Synthetic 100-operation workload | 44.240 s | 26.169 s |
| Tracked pipeline allocation | 12.01 MiB | 114.92 KiB |
| Real-photo output PNG | 283,460 B | 206,169 B |
| Sampled active median browser PSS | 355.85 MiB | 358.32 MiB |

![Real-photo scanning pipeline latency](https://raw.githubusercontent.com/BABACHURAN/CUPE/e3e02fd949da4ea88ed4f2301d7cb8413680130c/benchmarks/reports/assets/alpha4/real-scan-latency.svg)

On the tested phone, extended real-photo comparison gave 67.33% higher paired throughput and 40.12% lower median latency; all six real-photo paired comparisons passed exact decoded pixel checks. The 100-operation tests ran in separate fixed-order sessions; both completed and final decoded hashes matched. The 99.07% lower tracked working allocation is not a physical RAM reduction. Actual Android PSS advantage is inconclusive: different idle baselines, limited samples and roughly four-second sample windows. 2 GB testing and wider real-photo validation remain outstanding.

[Android synthetic results](https://github.com/BABACHURAN/CUPE/blob/release-alpha4-scan-lab/benchmarks/reports/build51-android-results-2026-12-07.md) · [Real-photo results](https://github.com/BABACHURAN/CUPE/blob/release-alpha4-scan-lab/benchmarks/reports/alpha4-real-scan-android-2026-12-07.md) · [Android physical RAM study](https://github.com/BABACHURAN/CUPE/blob/release-alpha4-scan-lab/benchmarks/reports/alpha4-android-physical-ram-2026-12-07.md) · [Cloud results](https://github.com/BABACHURAN/CUPE/blob/release-alpha4-scan-lab/benchmarks/reports/build51-cloud-results-2026-12-07.md) · [PDF compatibility](https://github.com/BABACHURAN/CUPE/blob/release-alpha4-scan-lab/benchmarks/reports/build51-pdf-compat-results-2026-12-07.md) · [Release CI](https://github.com/BABACHURAN/CUPE/actions/runs/47740278431)

Current scope: shared runtime, image preparation, binary scanning and PNG encoding. The full unified engine is a roadmap, not a completed suite. Next priority: direct packed binary PDF embedding (the existing PDF library expands packed PNG to RGB). General PDF compression, multipage validation, and production integration remain future work.

Target: Android devices with 2–4 GB RAM. Parent: [Chirag's Toolbox](https://github.com/BABACHURAN/chirags-toolbox).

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
Foundation development has started. [Core specification](docs/core-specification.md) · [Playground source](playground/index.html). Initial runtime, synthetic benchmark runner and unit tests are committed. Run `npm test` locally; serve the repository with `npm run serve` and open `/playground/`. [Open CUPE Lab](https://babachuran.github.io/CUPE/playground/). Initial Android smoke test succeeded. Resource-profile dashboard, synthetic worker tasks, JSON export and offline shell caching are committed but not yet validated on-device. For current experimental scanner evidence, see Alpha 4 above. Main retains the existing engine code; no production integration yet.
[Open CUPE Image Lab](https://babachuran.github.io/CUPE/image-lab/)

## License and branding

CUPE software is licensed under the [MIT License](LICENSE). Copyright © 2026 Chirag (BABACHURAN).

CUPE™ branding is subject to the separate [branding policy](BRANDING.md). See [copyright](COPYRIGHT.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

Official assets: [logo](docs/assets/cupe-logo.svg) · [banner](docs/assets/cupe-banner.svg) · [wordmark](docs/assets/cupe-wordmark.svg) · [favicon](docs/assets/favicon.svg).
