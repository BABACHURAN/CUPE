# CUPE C19 Compression & Performance Architecture

## Overview

The C19 redesign (`C19.3`–`C19.9`) preserves CUPE's bounded-memory runtime, buffer pool, worker pool, OPFS candidate vault, Shared Lab Framework, and QPDF structural validation while eliminating the primary bottlenecks identified in the C19.1/C19.2 Android profiling runs.

```mermaid
flowchart LR
  Input["Input PDF Blob"] --> SHA["C19.3 Hybrid SHA-256 Worker"]
  SHA --> Inspect["C19.4 Persistent QPDF Worker (WORKERFS + Cached WasmModule)"]
  Inspect --> Classify["C19.7 Document Classifier & Planner"]
  Classify -->|"Protected / Encrypted"| Retain["Retain Original"]
  Classify -->|"Text / Vector / Already Optimized"| QPDFOnly["QPDF Compress + Check"]
  Classify -->|"Scans / Mixed / Photo"| Budget["C19.6 Byte-Budgeted Inventory & Batcher"]
  Budget --> Extract["C19.5 Binary Extract (--json-stream-data=file)"]
  Extract --> ImgPool["C19.4 Persistent Image Worker Pool (2 slots)"]
  ImgPool --> Patch["C19.5/C19.8 Single QPDF Reconstruction (datafile)"]
  Patch --> Validate["QPDF --check + Inventory Parity"]
```

## Component Summary

### C19.3 — Hybrid SHA-256 (`labs/combined/muse-v5107/src/pdf/v5/blob-sha256.js`, `sha256-worker.js`)
- Replaced per-block `Uint32Array` destructuring (`let [a,b,c,d,e,f,g,h]=H`) with indexed `Int32Array` loads and signed 32-bit bitwise arithmetic (`| 0`).
- Hoisted `compressBlockOpt`, reused `W` (`Int32Array(64)`) and a single 128-byte tail/padding buffer.
- Supports four benchmarkable strategies: `js-reference`, `js-optimized`, `webcrypto`, and `adaptive`.
- Conservative WebCrypto admission (`admitWebCrypto`, default cap 4 MiB) avoids large single `ArrayBuffer` allocations on 4 GiB Android devices; larger files use bounded 256 KiB incremental chunks.
- Off-main-thread execution via `hashBlobInWorker` with immediate `worker.terminate()` on `AbortSignal`.

### C19.4 — Worker Lifecycle (`qpdf-lifecycle.js`, `labs/pdf/qpdf-worker.js`, `labs/pdf/image-worker.js`)
- Inspected pinned QPDF 12.2.0 (`qpdf.js`): confirmed it does **not** expose `instantiateWasm` or `wasmBinary`, so `instantiateQpdfModule` intercepts `WebAssembly.instantiate`/`instantiateStreaming` to reuse a compiled `WebAssembly.Module` across fresh `Module()` instances.
- Persistent `qpdf-worker.js` and `image-worker.js` integrate with `createWorkerPool` (`labs/combined/src/core/experimental/worker-pool.js`).
- `WORKERFS`-first source mounting avoids repeated full-document MEMFS copies; `sourceCache` caches source Blobs by `sourceId`; `createInspectionCache` avoids redundant `--json` inspections.

### C19.5 — Binary Image Transport (`binary-transport.js`)
- Verified pinned QPDF 12.2.0 supports `--json-output=2 --json-stream-data=file --json-stream-prefix=...` for binary extraction and `--update-from-json` with `"datafile"` references for binary reconstruction.
- Eliminates ~33% Base64 expansion and multi-megabyte JSON string allocations.

### C19.6 — Byte-Budgeted Image Processing (`byte-budget-planner.js`)
- Removes the fixed `.slice(0, 8)` image cap.
- `inventoryAllEligibleImages` inventories all monochrome and color/grayscale images, computes decoded raster size, skips oversized images with explicit reasons, and packs work into byte-budgeted batches (`planByteBudgetedBatches`).
- `processByteBudgetedImages` processes batches with bounded worker concurrency, releases extracted buffers immediately per batch, and persists accepted streams for single-pass reconstruction.

### C19.7 & C19.8 — Intelligent Compression Planner & Single Reconstruction (`compression-planner.js`)
- `classifyDocument` categorizes PDFs (`protected`, `text-vector`, `uncompressed-scan`, `monochrome-scan`, `grayscale-scan`, `photo-heavy`, `already-optimized`, `mixed-content`) and detects duplicate signatures and high effective DPI.
- `planCompressionRoute` selects `fast`, `balanced`, `maximum`, or `exhaustive` routes while strictly enforcing `lossless` invariants and protected-feature retention.
- Uses single QPDF reconstruction via binary `datafile` patching; custom streaming PDF writer was not needed because QPDF binary patching passed all correctness and byte-preservation gates.
