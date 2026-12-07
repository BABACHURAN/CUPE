<p align="center">
  <img src="docs/assets/cupe-banner.svg" alt="CUPE™ — Chirag's Unified Processing Engine" width="900">
</p>

# CUPE™ — Chirag's Unified Processing Engine

Lightweight, offline-first unified document and image processing engine optimized for low-end hardware, with modular architecture and benchmark-driven development.

**Current published release: [v0.2.0-alpha.3](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.3)** — experimental alpha software, not production-ready.

Next candidate: v0.2.0-alpha.4 (Build 3 reciprocal optimization; not released).

Target: Android devices with 2–4 GB RAM. Parent: [Chirag's Toolbox](https://github.com/BABACHURAN/chirags-toolbox).

## Architecture & workflow

<p align="center">
  <img src="docs/assets/cupe-architecture.svg" alt="CUPE public API, shared core, lazy module loader, processing engines and output" width="600">
</p>

The diagram is the architectural target. The shared runtime and initial image kernels are implemented; PDF and other planned modules are not yet delivered.

[Core Chip logo](docs/assets/cupe-logo.svg) · [Original workflow diagram](docs/assets/workflow.svg)

[Architecture specification](docs/architecture.md) · [Benchmark protocol](docs/benchmark-protocol.md) · [Development roadmap](docs/roadmap.md)

## Principles
- Minimal dependencies, lazy modules, memory-bounded processing.
- Explicit quality settings, cancellation and cleanup.
- Reproducible baseline versus experimental benchmarks.
- No Toolbox changes without approval.

## Planned tools (not implemented in this engine)
Extract Embedded Images; Batch Image Resizer; Image Format Converter; Word to PDF; PowerPoint to PDF; Invoice & Receipt Generator; CSV / Excel Converter; ZIP Extractor & Creator; PDF OCR (searchable PDF); Fun Photo Booth; Image Upscaler; Graph & Chart Generator.

## Implemented in Alpha.3
- Shared task runtime with progress, cancellation, cleanup and configurable tracked-buffer accounting.
- Reference, banded and rolling grayscale Sauvola binarization; rolling kernel tracks `width × height + 16 × width` bytes for output and scratch.
- Native streaming grayscale PNG encoder (CompressionStream required), with explicit canvas export alternative in the image lab.
- Browser playground, image lab, synthetic fixtures and regression tests.

## Try locally
Use Node.js 22 or 24 for tests; Python 3 for the local static server.

```sh
npm test
npm run serve
```

Open [Runtime Lab](http://localhost:8080/playground/) or [Image Lab](http://localhost:8080/image-lab/). Hosted entry points: [Runtime Lab](https://babachuran.github.io/CUPE/playground/) · [Image Lab](https://babachuran.github.io/CUPE/image-lab/). Hosted deployment freshness is not verified here.

## Benchmark evidence and release status
[Build 3D Android diagnostics](benchmarks/reports/build3d-android-2026-12-07.md) · [Changelog](CHANGELOG.md) · [Release checklist](docs/release-checklist.md).

The Build 3 candidate has repeatable warm-kernel improvements on one Android browser/device across synthetic 1, 3 and 12.53 MP fixtures. It remains separate from the released Alpha.3 kernel. Cold-start measurements, physical browser-memory validation for Build 3, full release regression checks and a review of the incremental performance target are required before promotion.

Tracked buffers are not total process RAM; a 2 GB hardware target is not a verified compatibility claim. No full scanner/PDF speed claim, real-document quality guarantee or Toolbox production integration is implied.

## License and branding

CUPE software is licensed under the [MIT License](LICENSE). Copyright © 2026 Chirag (BABACHURAN).

CUPE™ branding is subject to the separate [branding policy](BRANDING.md). See [copyright](COPYRIGHT.md) and [third-party notices](THIRD_PARTY_NOTICES.md).

Official assets: [logo](docs/assets/cupe-logo.svg) · [banner](docs/assets/cupe-banner.svg) · [wordmark](docs/assets/cupe-wordmark.svg) · [favicon](docs/assets/favicon.svg).
