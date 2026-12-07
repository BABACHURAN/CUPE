# Alpha 6 — unified compression research

Status: Build 1 policy prototype, isolated research branch. Alpha 5 published tag and main remain frozen for this work. Toolbox baseline source: [tool-pdf-tools.js lines 111–205](https://github.com/BABACHURAN/chirags-toolbox/blob/5624c662bf3d7289bf19c4ed0b282301d2525ed2/assets/tool-pdf-tools.js#L111-L205), blob b3e39d8ddbf72d6191faf0713b0f66891cabf56e. Light uses pdf-lib object-stream save; Balanced rasterizes at 150 DPI/.75 JPEG, Small 110/.60, Target tries nine whole-document raster passes from 200/.82 to 60/.36. Current code does not retain the smallest candidate across the ladder or explicitly guarantee no growth. Do not assume rasterized pages preserve text, vectors, links, annotations or accessibility.

## Build 1
- Dependency-free compression policy in src/pdf/compression-policy.js. Uses original Blob as no-growth fallback, bounded ladder, first validated target hit, smallest validated candidate if target missed. Abort propagates rather than returning output.
- No actual PDF parser or transcoder in Build 1. Inspection and validation must come from trusted internal adapters, not caller assertions from UI or arbitrary files. Unknown, protected, encrypted, signed, form/annotation-bearing documents fail closed. Rasterization requires explicit consent. Resource limits are byte/page policy limits, not browser RAM caps.
- Existing Alpha 5 writer remains unchanged; only trusted internal P32 outputs can use its packed route. Do not pass imported arbitrary PNG or PDF data into it.

## Architecture

Source -> inspect -> plan -> shared runtime -> adapter -> validate -> choose smallest safe output.
Routes: preserve original; lossless PDF structural optimizer; explicitly authorized JPEG raster route; separate trusted scanner P32 -> frozen packed PDF writer. Unsupported input returns original or a clear error. No general binary conversion by default.

## Next builds
2. Pin baseline dependencies and implement conservative PDF parser/validator and Light adapter. Verify searchable text, page geometry/order, permissions, metadata/features and rendered visual parity; reject uncertain input. No new libraries without review. Establish controlled fixtures with text/vector, photos, mixed scans, protected features and malformed documents. Independent Poppler/qpdf checks in CI.
3. Implement raster adapter with sequential pages, pixel/canvas budgets, cleanup and cancellation. Compare against exact baseline presets, measure file size and quality at equal settings. Explicitly warn about loss of text/vector semantics. Explore caching or size estimation only after measuring quality and RAM trade-offs.
4. Trusted P32 handoff and common runtime resource policies; measure scanner and compressor phases separately. Do not route arbitrary user PDFs into frozen writer.
5. Counterbalanced Android performance and memory tests including real documents, diverse content and 2 GiB hardware where available. Report physical PSS separately from tracked bytes; no universal RAM or speed claims.
6. Experimental Toolbox integration behind a feature flag after approval, with original path and rollback. Main and production untouched until gates pass.

## Build 1 acceptance
Node 22 and 24 policy tests: exact presets, target no-op, non-growth, validation, smallest valid candidate, protected document rejection, explicit raster opt-in, bounded attempts, cancellation, and error fallback. Synthetic Blob tests are policy tests only, not evidence of valid compressed PDFs, actual visual quality, lower RAM, or improved processing speed.
