# Alpha 6 memory admission and community algorithm review — 2026-12-07

## Verified bounded lossless experiment
[Run 47861543794](https://github.com/BABACHURAN/CUPE/actions/runs/47861543794), job 146776660237, successful. Actual canonical raw grayscale image fixtures, one browser session per size, Linux process-tree sampled PSS including file selection and output capture. All pages exact at 100 DPI in both MuPDF and PDFium; each raw replacement also verified against exact source pixels at native resolution; qpdf and page structure checks passed.

| Pages | Input bytes | Output bytes | Wall ms | Sampled peak PSS KiB |
|---:|---:|---:|---:|---:|
| 2 | 20004333 | 2299652 | 767 | 175056 |
| 20 | 200041253 | 23031219 | 6957 | 242640 |
| 100 | 1000205743 | 115102362 | 34773 | 355590 |

Synthetic raw images and narrow canonical grammar; not representative of already-compressed camera JPEGs or arbitrary PDF. No Android inference or constant-memory claim. Browser Blob storage and native stream allocations are not hard bounded by JavaScript counters.

## Provisional user-facing admission ceilings
Research implementation: src/pdf/memory-admission.js and src/pdf/low-memory-scan.js. No production routing or UI integration.

| Tier | Coarse deviceMemory hint | Input MiB | Pages | Decoded image MiB | Retained replacement MiB | Cooperative deadline |
|---|---|---:|---:|---:|---:|---:|
| constrained | unknown or <4 GiB | 32 | 50 | 8 | 16 | 60 s |
| low | 4 to <8 GiB or explicit low on >=8 GiB | 64 | 100 | 16 | 32 | 90 s |
| standard | >=8 GiB, auto or standard | 128 | 100 | 32 | 64 | 120 s |

No user setting can promote an unknown/low-memory device above its tier. Source size checked before any read, then canonical parser enforces page/image/retained/time caps. Generic second admission gate requires trusted inspection of protected features and decoded bytes; not connected to a general parser. Single-image sequential processing; no rasterization fallback. Browser deviceMemory is a rounded/clamped hint, not live available RAM. Deadlines are cooperative, not a hard watchdog. Current ceilings are conservative and must be calibrated with real devices; users should receive an explicit explanation and original, not a misleading successful compression. Reject/retain original if oversized; no automatic splitting, quality loss or upload. Separate research large-file path must not bypass user-facing limits. Add a verified OPFS route before relaxing ceilings. Future app-level single-job lock, worker watchdog, cancellation, memory-pressure recovery, quota checks and temporary file cleanup mandatory before integration.

## Community reference designs (not imported dependencies)
- QPDF (Apache-2.0): selective JPEG replacement only if smaller, stream compression and object streams. Reference for safe PDF object transformations and external correctness checker. https://qpdf.readthedocs.io/en/stable/cli.html
- Apache PDFBox: buffered random reads and mixed scratch-file caching, useful design for OPFS spill. https://pdfbox.apache.org/3.0/migration.html
- MuPDF: garbage collection/deduplication, stream compression, bilevel CCITT. External validation/benchmark only; do not embed AGPL code in runtime without license review. https://mupdf.readthedocs.io/en/latest/tools/mutool-clean.html
- PNG scanline filters (Sub, Up, Paeth) plus PDF FlateDecode predictor 15: reversible difference coding; evaluate bounded two-row buffers and exact reconstructed samples. No new library required. Benchmark against existing raw Flate and 1-bit predictor path. https://www.w3.org/TR/png/
- libjpeg-turbo jpegtran: optimize entropy coding while retaining quantized DCT coefficients; investigate metadata and color handling, WASM size and coefficient memory before adoption. https://github.com/libjpeg-turbo/libjpeg-turbo/blob/main/doc/usage.txt
- libdeflate: fast per-buffer compression, no streaming API, not suitable for whole large streams. Optional bounded-object benchmark only. https://github.com/ebiggers/libdeflate
- Zopfli: slow Deflate optimization, not default for budget phones. https://github.com/google/zopfli
- Internet Archive PDF Tools: MRC reference; segmentation can lose faint writing, equations or marks, so do not automatically apply. https://archive-pdf-tools.readthedocs.io/en/latest/mrc.html
- CCITT G4: exact bitonal coding; compare against packed 1-bit Flate on clean and noisy monochrome pages. Binarization itself is lossy when original has shades. No lossy JBIG2 substitution.
- OPFS: random/sequential file-backed scratch/output, dedicated worker access handle, check estimated quota and handle failures, clean partial files. https://developer.mozilla.org/en-US/docs/Web/API/FileSystemSyncAccessHandle
- Device memory API: https://developer.mozilla.org/en-US/docs/Web/API/Navigator/deviceMemory

Order of work: admission/worker safety; predictor A/B; OPFS transaction writer; bounded object deduplication; classic/xref-stream parser; lossless JPEG entropy optimization; selective image quality search; CCITT G4; MRC only after native-resolution quality/semantic checks. No new runtime dependencies adopted. For each change benchmark size, wall time, PSS, native pixel equality where lossless, protected structure, cancel/recovery, CPU/thermal/battery on 2/4 GB physical Android. Use identical synthetic and real consented public test corpus and pin license/versions. Desktop successes are not release gates.
