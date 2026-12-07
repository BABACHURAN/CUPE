# CUPE Competitive Benchmark Suite (CBS)

Status: Focused desktop and single-device Android Doxa comparisons published. Browser and isolated memory worker smoke tests passed. Broader hardware and end-to-end tracks remain pending. Baseline: CUPE alpha.3 Build 6, merge commit 41d690c0ba2cd1c7bfe4e3028f8b0b17309d724d. Extends [benchmark protocol](../../docs/benchmark-protocol.md). No main or Toolbox changes. Doxa is approved as a benchmark-only dependency.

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


## Build 2: paired benchmark runner

From the repository root with Node.js 22 or 24:

```sh
node benchmarks/competitive/run.mjs --kind shadowed --width 1000 --height 1000 --warmups 2 --runs 10
```

Redirect stdout to a JSON file outside the repository if desired; progress is printed to stderr. Example Windows CMD: append `> "%TEMP%\cupe-cbs-report.json"`. The CLI attempts to record git revision and dirty status (null if unavailable), plus host OS, CPU and RAM. Other flags: --seed, --budget (MiB), --radius. Run one fixture per invocation. Default 64 MiB per engine; the retained input, optional mask, and comparison output are outside that budget. Large fixtures can consume more browser/process memory than the tracked allocation.

The runner alternates rolling/banded order, excludes two warmup rounds from default timing summaries, records each measured timing and tracked allocation, computes interpolated median and IQR, compares every paired output pixel, and reports synthetic ink precision/recall/F1 for labeled fixtures. Failed engine runs are recorded with an error, and the CLI exits nonzero for any failure or pixel mismatch, including warmups. Aborted runs reject without a complete report; browser termination or OOM cannot be captured by this runner. Fixture generation, hashing, scoring and comparison are outside timed sections; cooperative yields remain inside. These are warm kernel results only, not end-to-end measurements or an independent external comparison. Browser UI, external adapters, encoded fixtures, cold-start and browser PSS automation remain pending.

Run `node --test benchmarks/competitive/runner.test.js` or `npm test`.


## External desktop benchmark

[external-pair.js](external-pair.js) compares CUPE rolling and the pinned Doxa WASM on identical grayscale fixtures. [external-desktop.mjs](external-desktop.mjs) verifies both binary hashes against the successful compatibility build, then runs six configurations: shadowed seed 42 at 1, 3 and 12.53376 MP, each with production cooperative CUPE and experimental non-yield CUPE. Each configuration uses a fresh Doxa instance, two warmups and ten measured pairs, alternating order. Doxa native call is synchronous. Non-yield CUPE uses yieldRows=height, not a production configuration.

Timing includes output allocation, Doxa input/output copies and cleanup, and CUPE runtime execution; module initialization is separate. Doxa call-only time is diagnostic and is not the primary comparator. Fixture generation, hashing, quality scoring and parity are outside timing. Record errors, border/interior mismatches and ink scores; no physical memory claim from tracked bytes or WASM heap capacity. Configuration order is fixed and this is one hosted Linux/Node session, not browser/Android evidence. No universal exactness or superiority claim.

CI [desktop workflow](https://github.com/BABACHURAN/CUPE/actions/workflows/cbs-desktop.yml) downloads the previously verified artifact (run 47708234980), so it uses identical binary bytes rather than a fresh build. The artifact has a finite retention period. Reports are uploaded even on benchmark failure. For manual execution, extract that artifact to doxa-build and run `node benchmarks/competitive/external-desktop.mjs doxa-build doxa-results`. No package installation needed. The script exits nonzero for mismatches or failed runs, while preserving reports.


## Build 4: browser lab

The [browser lab](browser/index.html) runs the paired benchmark in a dedicated module worker. It verifies local Doxa WASM and JS file hashes against the compatibility artifact, imports the local JS module and supplies the verified WASM bytes. Use only the unchanged packaged files from the CI artifact; the JS import is a separate local load. Every run creates a new worker and a fresh Doxa instance. Cancel terminates the worker, including synchronous WASM execution, and discards incomplete results. The UI exports completed reports only. Termination is not cooperative WASM cancellation.

The [browser CI](https://github.com/BABACHURAN/CUPE/actions/workflows/cbs-browser.yml) packages all necessary source and verified external files into the cbs-browser-lab artifact and attempts a real headless Chrome smoke test (cancel, retry, 1 MP parity, report availability). Package provenance includes source SHA, toolchain information and binary hashes. CI does not substitute for physical Android testing.

Extract the package, open CMD in the extracted folder and run `python -m http.server 8080 --bind 127.0.0.1`. Desktop: open http://localhost:8080/benchmarks/competitive/browser/ in Chrome. Android: USB connect, use `adb reverse tcp:8080 tcp:8080` (select device with -s or -t when needed), open the same localhost address. Secure context required for Web Crypto. No public internet needed; local HTTP server must remain reachable. This package has no service worker and does not establish standalone offline reload.

Start with 1 MP and 10 measured pairs, production schedule. Export JSON before selecting another size. Actual browser RAM requires separate controlled single-engine sessions; paired worker timings and WASM heap capacity are not physical RAM comparisons. Physical 2 GB tests remain unavailable unless suitable hardware is found.

## Focused Android results (7 December 2026 IST)

- [Published Android benchmark report](reports/doxa-android-2026-12-07.md) and [recomputable anonymized sample data](reports/doxa-android-2026-12-07.json).
- [Desktop benchmark report](reports/doxa-desktop-2026-12-07.md).
- [Isolated memory lab](browser/memory.html) and [validated package run](https://github.com/BABACHURAN/CUPE/actions/runs/47711003546). Use Monitor v2 with separately timed single-engine sessions; phase-aware PSS is preliminary, not exact engine RAM.

Focused Doxa testing is complete. The broader CBS gates are not all closed: independent additional competitors, end-to-end pipelines and other device classes are not validated. Next work: reproducible regression baselines and exact optimization experiments; no new production dependency.

## Integer-column optimization experiment

[integral candidate](integer-candidate.js) is a benchmark-only copy of the production rolling row kernel with unchanged arithmetic, using Uint32Array for both column accumulators when min(height, 2*radius+1)*65025 <= 4294967295, otherwise Float64Array. Horizontal totals remain exact JS Numbers. At radius 15, column squares are bounded by 2,015,775; at width 3072 scratch drops from 48 KiB to 24 KiB (total tracked output+scratch drops from 12 MiB to 11.9765625 MiB). This is not a whole-browser memory claim. [Correctness tests](integer-candidate.test.js) cover clipped windows, parameter extremes, overflow boundary, memory budget, cancellation and reuse. Run `node --test benchmarks/competitive/integer-candidate.test.js` and `node benchmarks/competitive/integer-desktop.mjs integer-results` on Node 24. [CI](https://github.com/BABACHURAN/CUPE/actions/workflows/cbs-integer.yml) gates six paired desktop configurations on exactness tests. Both engines use identical fixture bytes, two warmups and ten alternating measured pairs per resolution and scheduling mode. No-yield control is experimental. Promotion requires exact parity and repeatable measured gains, including Android before any mobile claims; no automatic production adoption.

Result: [Integer desktop experiment](reports/integer-desktop-2026-12-07.md) passed exactness but Uint32 was slower in all six configuration medians. Retain Float64 in production. Next explore exact threshold short-circuiting; no Android claim.

## Build 2.1 Toolbox comparator (non-exact)

[Toolbox scanner adapter](toolbox-adapter.js) snapshots the actual `adaptiveBW` function from [Toolbox scanner source](https://github.com/BABACHURAN/chirags-toolbox/blob/main/assets/tool-scanner.js), source blob `d656ef1cdbc04b0f28421cc0fef1ff8c51024596`, with the owner's requested benchmark-only use. No Toolbox repository changes. The wrapper converts the common grayscale bytes to opaque RGBA, executes the unchanged function, then extracts binary grayscale; all adapter work is timed and kernel-only time is separately logged. Toolbox uses radius clamp(round(min(width,height)/22),16,90), k=.18, R=128 and a flat-paper correction when std<4. CUPE uses radius 15, k=.2, R=128. Output differences and synthetic ink scores are reported, not treated as parity failures for this alternative algorithm; exact gates remain for alpha.3 and Doxa. This is not the complete Document B&W preset (contrast preprocessing excluded), scanner, or PDF workflow. Toolbox array estimate sums explicit adapter and kernel arrays (not simultaneous live bytes or PSS); at 12.53 MP roughly 299 MiB excluding shared fixture and engine/browser overhead. Start at 1 MP, stop if memory pressure causes instability, never silently resize. Use the isolated memory lab only after safe paired tests. No results claimed until physical tests are collected.
