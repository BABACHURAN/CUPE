# CUPE Competitive Benchmark Suite (CBS)

Status: Build 1 deterministic fixture generator and regression tests committed; no competitive results yet. Baseline: CUPE alpha.3 Build 6, merge commit 41d690c0ba2cd1c7bfe4e3028f8b0b17309d724d. Extends [benchmark protocol](../../docs/benchmark-protocol.md). No main or Toolbox changes, no added dependencies.

## Tracks

| Track | Comparison | Interpretation |
|---|---|---|
| A: exact kernel | CUPE rolling, banded, direct-window oracle, external equivalent Sauvola | Compare same 8-bit grayscale buffer, radius, k, R, clipped borders, population variance, threshold and rounding. Document any incompatible semantics; do not label unequal outputs exact. |
| B: alternative algorithms | Candidate OpenCV.js adaptive threshold or equivalent external document binarization | Different algorithms (e.g. Gaussian or mean) are quality/speed tradeoffs, not exact Sauvola competitors. Verify API/build and license first. |
| C: end-to-end | Pinned Toolbox scanner versus CUPE equivalent pipeline | Same original encoded fixture, resolution, requested output and quality settings. Separate decode, grayscale, kernel, preview, encode and end-to-end. Missing pipeline functionality is a limitation, not a win. |
| D: hardware | Same implementations on actual 2, 4 and 6 GB Android, plus desktop reference | Record device/browser/OS, available RAM, battery, thermal status and test failures. Browser deviceMemory is only a coarse hint. |

Candidate external implementations (including Leptonica or an independently maintained rolling Sauvola implementation) require source, version, license, API, border semantics and platform verification before selection. Native desktop benchmarks are not equivalent to Android browser benchmarks. External libraries, if approved, are benchmark-only and isolated from CUPE production code. No CDN dependency during offline runs.

## Fixtures and measurement

- Deterministic synthetic fixtures: uniform, gradients, edges, fine text-like strokes, noise and shadowed pages; odd widths, small dimensions and representative 1, 3 and 12 MP sizes. Public document fixtures only with verified licenses and recorded hashes. No private notebook images committed.
- Use the same grayscale bytes for track A. Use same encoded input for C. Record SHA-256, dimensions, parameters and build/commit identifiers.
- Distinguish initialization/cold startup (including WASM loading if applicable) from warm kernel runs. Warm up each engine twice, collect at least ten measured runs per fixture with alternating engine order. Record raw runs, median and IQR; do not infer reliable tail percentiles from ten samples. Keep output lifetimes and timing boundaries equivalent.
- Exact track: compare dimensions and every decoded output pixel against oracle or matched reference; report mismatched pixels and fraction, not just file sizes. Different algorithm track: use labeled synthetic ground truth or licensed labeled fixtures, report foreground precision/recall/F1 and visual failure cases; don't assert OCR improvements without OCR tests.
- Report tracked allocations only where comparable, measured browser PSS separately (Monitor v2), summed RSS with shared-page caveat. Log workload boundaries and completed operations; use repeated sessions, idle baselines, equivalent browser state and sampling settings. Sampled maxima are not instantaneous peaks.
- Report timeout, OOM, cancellation and recovery outcomes; no silent resizing or omitted failures. Measure bundle bytes and offline cache assets separately from processing RAM.

## Gates

1. Establish reproducible baseline and deterministic fixtures with regression tests.
2. Verify and pin one external equivalent algorithm and one practical browser competitor, with explicit approval before adding dependencies.
3. Run paired desktop sanity tests and confirm correctness.
4. Run paired real-device tests and offline verification; mark unavailable 2 GB hardware as untested.
5. Publish raw anonymized reports, scripts, plots and limitations. Do not claim superiority until comparable evidence exists.

CUPE alpha.3 remains stable. CBS is experimental and not a production integration or beta.1 release.


## Build 1: fixture API

`makeFixture({kind, width, height, seed: 12345, withMask: false})` in [fixtures.js](fixtures.js) returns versioned row-major grayscale bytes and an optional ink mask (1 = intended ink, 0 = background). Six kinds: uniform, gradient, edge, noise, document and shadowed. The final two use synthetic text-like strokes, not actual characters; they are useful for segmentation checks, not OCR evaluation. The seeded xorshift32 generator and integer intensity rules are deterministic. The default omits the mask to avoid a second full-image allocation. Maximum 16,777,216 pixels per fixture; no resizing. Generate outside timed kernel sections and retain only the needed fixture. Encoded image fixtures, hash-bearing benchmark reports and a browser runner are not yet implemented.

Run `node --test benchmarks/competitive/fixtures.test.js` or the repository-wide `npm test`. 
