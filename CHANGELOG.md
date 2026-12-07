# Changelog

## Unreleased — Alpha.4 candidate
- Experimental Build 2.1 guarded squared threshold and Build 3 reciprocal interior computation, on separate development branches.
- Build 3D balanced Android diagnostics: six sessions, exact synthetic-fixture parity and unchanged tracked allocation. See [report](benchmarks/reports/build3d-android-2026-12-07.md).
- Release gates: cold-start, physical memory, regression and performance review. These changes are not yet part of the released kernel.

## v0.2.0-alpha.3
- Rolling grayscale Sauvola binarization with bounded column scratch, cooperative scheduling and cancellation.
- Streaming lossless 8-bit grayscale PNG export using native CompressionStream, with an explicit canvas alternative.
- Reference and banded implementations retained for comparison.
- Runtime and image labs, tests and benchmark infrastructure.
- [Published release](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.3).

## Earlier foundation
- Shared task runtime, memory reservation accounting, progress, cancellation, cleanup and synthetic benchmark playground.
- Earlier version history is available through Git tags and commits; this entry is not an exhaustive historical reconstruction.
