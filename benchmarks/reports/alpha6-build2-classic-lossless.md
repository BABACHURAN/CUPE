# Alpha 6 Build 2 — classic PDF lossless prototype

Status: experimental research; not a production PDF safety boundary. The candidate uses the existing pinned Toolbox PDF library only for structural inspection; CUPE directly rewrites eligible page content streams via native CompressionStream. No rasterization. The Alpha 5 packed writer is unchanged.

## Scope
- Input: simple PDF 1.4–1.7, single classic xref table, contiguous generation-zero objects, direct stream lengths for eligible content, allowlisted object keys/types, 16 MiB source/candidate cap, 2,000 indirect objects, 100 pages, bounded page tree traversal.
- Only uncompressed page Contents streams of at least 128 bytes with a plain direct Length dictionary are candidates. Original bytes of every other object and trailer are preserved; offsets are rebuilt. Native FlateDecode is added only when the replacement is smaller.
- The candidate is parsed again, page count checked, untouched object segments compared byte-for-byte, and every changed stream inflated with a length bound and compared to the original. Build 1 retains the original when output is not smaller, inspection or validation fails, or dependencies are unavailable. Cancellation is cooperative; synchronous parsing may not be interruptible.
- Unknown structures, xref streams, incremental updates, encrypted/protected documents and unsupported keys are not optimized. This is deliberately narrow and may reject ordinary valid PDFs. No claim of comprehensive PDF security or malformed-file detection. Only controlled fixtures are currently tested; untrusted PDF parsing needs isolation, adversarial validation and resource controls before any public file-picker lab.

## Baseline dependency
Reuse Toolbox asset lib-3.js from commit 5624c662bf3d7289bf19c4ed0b282301d2525ed2, SHA-256 0f9a5cad07941f0826586c94e089d89b918c46e5c17cf2d5a3c6f666e3bc694f. CI downloads and verifies the pinned existing bundle; no third-party binary is added to CUPE source. Redistribution audit remains pending. Independent qpdf and Poppler are CI tools only.

## Initial cloud evidence
[Run 47764013177](https://github.com/BABACHURAN/CUPE/actions/runs/47764013177) passed on a two-page synthetic PDF (searchable text, repeated vector operations, one RGB image, metadata, rotated second page).

| Metric | Result |
|---|---:|
| Original bytes | 20657 |
| Optimized bytes | 4472 |
| Reduction | 78.35% |
| Single measured operation | 33.52 ms |
| Output page count | 2 |
| Unsupported/failure fixtures retained exactly | 8 |

Independent qpdf syntax/stream check passed for both PDFs. Poppler extracted identical text, image data and 144 DPI page rasters byte-for-byte; selected metadata and page geometry fields matched. Second pass kept the already optimized original. This is one controlled, intentionally compressible fixture, not a typical real PDF or a comparison against Toolbox Light mode. No Android timing or physical RAM claim.

## Hardening
Added page-tree cycle/parent/count checks and three further fallback cases (cyclic page tree, inconsistent count, valid xref-stream PDF). [Stricter CI run 47764140643](https://github.com/BABACHURAN/CUPE/actions/runs/47764140643) and regression run 47764140571 both passed. The final fixture again shrank from 20,657 to 4,472 bytes (78.35%); this run took 96.78 ms for one operation. All 11 fallback cases retained the input exactly. Independent qpdf and Poppler checks again passed. Both timing observations are single cloud runs, not comparable benchmark medians. [Download synthetic evidence](https://github.com/BABACHURAN/CUPE/actions/runs/47764140643/artifacts/16035860298).

## Remaining Build 2 gates
Broader fixtures, genuine encrypted/signed PDFs and independent corpus validation; same-input benchmark against pinned Toolbox Light; isolated worker and cancellation/resource stress; physical Android testing. Do not integrate into Toolbox yet. Raster Build 3 remains separate.
