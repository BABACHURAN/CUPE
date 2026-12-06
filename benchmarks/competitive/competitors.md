# CBS Build 3 — external competitor selection

Status: research and selection only; external execution not implemented. No dependencies approved or installed.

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

Obtain explicit approval to introduce benchmark-only Doxa artifacts. Then pin revision and WASM artifact, audit wrapper API and numeric compatibility, implement isolated adapter, and run small fixture parity checks before performance comparisons. No production CUPE or Toolbox dependency changes. No external performance results yet.
