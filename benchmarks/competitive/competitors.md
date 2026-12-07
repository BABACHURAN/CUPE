# CBS Build 3 — external competitor selection

Status: Doxa benchmark-only dependency approved; pinned build and compatibility gate committed. Small-fixture compatibility CI passed; larger-image performance and browser tests pending.

## Primary candidate: Doxa

- Upstream: https://github.com/brandonmpetty/Doxa
- WebAssembly documentation: https://github.com/brandonmpetty/Doxa/blob/master/Bindings/WebAssembly/README.md
- Browser demo: https://brandonmpetty.github.io/Doxa/WebAssembly/
- Upstream documents CC0-1.0 licensing, C++ core and experimental JS/WASM binding for browser and Node. It cites Chan's 2019 memory-efficient local adaptive binarization work: https://arxiv.org/abs/1905.13038.
- The inspected historical Chan calculator (https://github.com/brandonmpetty/Doxa/blob/master/Doxa/ChanMeanVarianceCalc.hpp) uses uint16 and int32 column arrays, clipped windows and population variance. Nominal auxiliary columns are 6*(width+1) bytes in that historical source, versus 16*width in CUPE alpha.3. This is not a measured RAM comparison or a confirmed claim about the current WASM artifact.
- Doxa's actual Sauvola header was inaccessible during research. Current default backend, threshold arithmetic, window limits, wrapper copying and exact binary revision remain unverified. Do not assume parity. Choose a full source SHA and pin toolchain/build flags and artifact SHA-256 before execution. Verify license at that revision. Inspect narrow-image and large-window safety; start only with width and height >=31, window=31, k=.2, R=128 (if configurable). Check integer sum limits at the pinned revision.
- Evaluate same grayscale fixture bytes with normalized black=0 and white=255. First compare all pixels, then interior/border mismatch counts; compare against a direct-window oracle on small supported images. Include output allocation/copying and wrapper timing as separately labeled measurements. No fake exact parity from cropping differences.
- Build locally or obtain authenticated upstream assets after explicit approval. Keep any WASM/JS assets benchmark-only and offline; no network dependency in measured runs. Measure initialization, steady-state kernel/adapter, memory and bundle size separately. Record if execution blocks the worker and cannot cooperatively cancel. Do not equate WASM heap reservation with physical PSS.

## Secondary candidates

- scikit-image threshold_sauvola: https://scikit-image.org/docs/stable/api/skimage.filters.html . Independent desktop reference candidate; compare only matched interior semantics until border treatment and threshold equality verified. Python/NumPy overhead is not a browser performance comparison.
- Leptonica: https://github.com/DanBloomberg/leptonica/blob/master/src/binarize.c . Native library, mirrored borders documented in source. Separate algorithm behavior and native baseline, not exact CUPE or mobile browser parity by default.
- OpenCV.js: candidate alternative browser thresholding baseline; verify specific build/API (including whether ximgproc Sauvola is available) and license before selection. Gaussian/mean adaptive threshold cannot be advertised as identical Sauvola.

## Execution gate

Approval obtained. Pinned source and isolated adapter are committed; run compatibility gate before performance comparisons. No production CUPE or Toolbox dependency changes. No external performance results yet.


## Pinned revision and compatibility gate

Source: https://github.com/brandonmpetty/Doxa/tree/f95c0c04a49287d17f53c7582162ef6278309b6f (LICENSE verified CC0 1.0). At this revision Sauvola uses ChanCalc.hpp, two padded int32 column vectors and an all-zero row: nominal auxiliary element storage 8*(width+windowSize)+width bytes (27,896 bytes for 3072 px, window 31). This supersedes the historical 6-byte-per-column observation; excludes vector metadata, allocator overhead and other runtime memory.

The pinned source uses clipped population counts and R=128, but cached reciprocal multiplication rather than division, no variance clamp and different threshold comparison behavior for NaN. Exact floating-point parity is not presumed. Adapter restricts width and height to >=31, <=16,777,216 total pixels, radius=15, k=.2, R=128. It calls upstream Embind directly to explicitly delete the Binarization object and free both WASM buffers; the upstream convenience wrapper lacks explicit deletion of that object. Call timing and adapter-before-cleanup timing are separately named; neither is yet a published speed comparison. Native synchronous WASM is not cooperatively cancellable.

CI workflow cbs-doxa.yml builds the upstream bindings with Emscripten 4.0.10, -O3, SIMD128, modular ES6 and memory growth. The image tag is version pinned, not immutable; the actual image digest and compiler version are captured. Build outputs, license, exact revision and SHA-256 hashes are uploaded as a CI artifact, not committed to main. Small-fixture smoke script compares six deterministic 47x39 images against independent direct-window oracle and reports border/interior mismatches. Any mismatch fails the exact-compatibility gate while retaining the report. This is not a timing or RAM study. Browser execution and broader parity are pending.

## Initial compatibility result (2026-12-07 IST)

[CI run 1](https://github.com/BABACHURAN/CUPE/actions/runs/47708234980) succeeded. [Raw report](reports/doxa-compatibility-2026-12-07.json) recovered from the job logs. Six 47x39 fixtures, 10,998 pixels per engine compared against direct-window oracle, 21,996 combined comparisons, zero mismatches including borders. Node v24.22.3. WASM 158625 bytes; JS glue 53137 bytes; combined 211762 bytes uncompressed. Reported WASM heap capacity 16908288 bytes; not physical RAM. [Build artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47708234980/artifacts/16011604891) contains compiled binaries and provenance, expires 2027-03-06. No speed claims; small fixtures do not prove universal parity.
