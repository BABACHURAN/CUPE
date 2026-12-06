<p align="center">
  <img src="docs/assets/cupe-banner.svg" alt="CUPE — Chirag's Unified Processing Engine" width="900">
</p>

# CUPE — Chirag's Unified Processing Engine

Lightweight, offline-first unified document and image processing engine optimized for low-end hardware, with modular architecture and benchmark-driven development.

**v0.1.0 — Foundation (planning)**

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
Architecture, benchmark protocol and independent testing playground. Implementation requires architecture approval. No performance claims or production integration yet.
