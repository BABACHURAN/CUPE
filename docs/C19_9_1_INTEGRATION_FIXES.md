# C19.9.1 — integration fix preview (NOT production)

Base: Antigravity bundle `43536b59414c714a71767a7870f535ccb9e0d262`, descended from `d635affa88c88e9d793f702a0fa4d3717c0e2a6e`. Six original commits preserved locally. Main and Toolbox are not changed.

## Changes
- Correct module dependency (`../../../src/core/experimental/worker-pool.js` from the performance lab); static transitive import test.
- One reply protocol for accepted/rejected mono and color images; binary `ArrayBuffer` transfer into and out of the integrated image worker. Legacy Base64 replies remain supported.
- Accepted streams are written to OPFS using serialized admission, up to min(input bytes, 28 MiB) and 4096 files. Host retains metadata and file snapshots, not all accepted arrays. Final binary patch mounts `/df` using WORKERFS Blob references. No silent in-memory patch fallback; when OPFS is unavailable, skip image work, retaining the smaller valid reference/original. Actual browser filesystem behaviour remains untested.
- Integrated admission uses at most 4 MiB estimated decoded raster per batch and up to two concurrent images. Encoded extraction and metadata output guarded before host transfer. This is NOT an end-to-end physical-memory bound; QPDF output, extraction files, internal heap, codec scratch buffers and Blob construction still allocate.
- Lossless integrated route retains JPEG, rejects layered lossy mode, holds dedup/repoint and resizing until quality/preservation tests pass. Planner reports single reconstruction route, even when maximum requested a second pass. No hidden second pass.
- Restore baseline reference hashing; hybrid dedicated hashing worker for integrated route only, explicit 8 MiB estimate budget. Baselines and integrated runs have distinct revision identifiers.
- Cancellation waits for all in-flight batch operations to settle; stage coverage reports interval union to avoid double-counting parallel work. Avoid unnecessary source Blob cache retention. Candidate selection retains smallest structurally validated output; OPFS candidate-vault path reads/validates winning artifact.

## Verification (2026-12-10)
Pinned QPDF JS/WASM recovered from prior CUPE source archive. Both SHA-256 values matched pinned lab source. Node v22.16.0 Linux x64 regression suite: 104 passed, 0 failed, 0 skipped. Includes prior 99 tests plus five integration tests: static imports; actual mono codec binary/legacy protocol and decoded parity; staged patch contract with mock filesystem; batch cancellation; profiler overlap.

Command: `node --test tests/*.test.js labs/combined/muse-v5107/labs/performance/profile.test.js labs/shared/registry.test.mjs labs/shared/report-model.test.mjs benchmarks/competitive/*.test.js benchmarks/packed-pdf/writer.test.js scan-lab/engine.test.js`

Place verified qpdf.js and qpdf.wasm in `${TMPDIR:-/tmp}/cupe-qpdf-cache/` before tests; they are not redistributed here. Node smoke command: `node benchmarks/c19/c19-9-1-node-smoke.mjs <output-directory>`. Real pinned QPDF WASM, real codecs, Node protocol shim, disk adapter, MEMFS reconstruction (NOT browser OPFS/WORKERFS). Results: `benchmarks/c19/results/c19-9-1-node-smoke.json`; synthetic 12 mono, 12 gray, 340 mono images, all 364 processed and accepted. All 364 pages rendered identically at 72 DPI against both custom and reference candidates (PyMuPDF). QPDF-only won on all three fixtures; the custom path did not improve compression ratio on these fixtures.

Browser attempt: Chromium launched, but localhost navigation returned `net::ERR_BLOCKED_BY_ADMINISTRATOR`. No browser execution, OPFS/WORKERFS integration, Android Chrome timing, memory/PSS, real Apollo original or 100–200 MB stress tests claimed. Original 16/48 MiB input limits unchanged. Independent real-world render quality still required. Keep research branch separate and do not release V6.0.

## Phone test after research preview hosting
Use same original Apollo PDF, Exact + Lossless. Start with QPDF-only, single pass, integrated Fast and Balanced (same retention); export each complete report. For integrated check `cupePasses.original`, `staged`, `runtimeSkipped`, `performance`, `sha256Summary`, candidate validation and cleanup. Compare actual output visually. Test unoptimized image-heavy PDF separately. Cancel an integrated run, then rerun and inspect cleanup. Do not use large-file opt-in or 50x stability until initial correctness passes.
