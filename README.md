<p align="center">
  <img src="docs/assets/cupe-banner.svg" alt="CUPE™ — Chirag's Unified Processing Engine" width="900">
</p>

# CUPE™ — Chirag's Unified Processing Engine

Lightweight, offline-first unified document and image processing engine optimized for low-end hardware, with modular architecture and benchmark-driven development.

**v0.2.0-alpha.4 — Experimental binary scanner prerelease (release branch)**

[Real-photo Scan Lab](https://raw.githack.com/BABACHURAN/CUPE/release-alpha4-scan-lab/scan-lab/index.html) · [Alpha 4 release notes](docs/releases/v0.2.0-alpha.4.md) · [Published prerelease](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.4) · [Benchmark graphs & complete evidence](benchmarks/reports/alpha4-release-report.md)

The P32 binary scanner and Y16 compatibility candidate are available for evaluation. The proposed unified architecture below is not fully implemented. No production integration.

Target: Android devices with 2–4 GB RAM. Parent: [Chirag's Toolbox](https://github.com/BABACHURAN/chirags-toolbox).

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

[Full Android RAM report](benchmarks/reports/alpha4-android-physical-ram-2026-12-07.md)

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
