# PDF-R2 — exact encoded image deduplication research

Planner commit 14586a9fa664e8e31ab5b922c2194eb346839c4e. Isolated research only.

## Fresh native feasibility probe
Linux x64, PyMuPDF 1.26.7. Deterministic synthetic PDFs with distinct image stream objects, grayscale 256x256 JPEG quality 85, pseudo-random pixels. Compare save(garbage=3, deflate=False) to save(garbage=4, deflate=False). Single timed native save per mode; excludes input generation, rendering and hash validation. These are not timings or output sizes for CUPE browser, QPDF, Adobe or Toolbox.

| Fixture | Pages | Input bytes | Garbage 3 bytes / ms | Garbage 4 bytes / ms | Image objects before / after |
|---|---:|---:|---:|---:|---:|
| duplicates-100 | 100 | 4487840 | 4485204 / 10.35 | 59506 / 6.41 | 100 / 1 |
| mixed-500 | 500 | 22463449 | 22450013 / 95.41 | 1190320 / 62.64 | 500 / 25 |
| unique-100 | 100 | 4493056 | 4490416 / 8.20 | 4480223 / 11.28 | 100 / 100 |

All 1400 page comparisons across both modes matched original rendered RGB pixels at default 72 DPI, raw encoded image stream hashes by resource name, text, and page rectangles. Synthetic documents contain no substantive text or complex features; this is not proof of general semantic equivalence. No physical RAM measured. PyMuPDF is only a native reference probe, not a new CUPE dependency.

## Browser-compatible planner
plan.mjs implements plan-only exact encoded-byte equivalence of simple image dictionaries. It skips complex dictionaries, masks, alternate color spaces, decoding parameters, unsupported filters, and oversized streams. FNV bucket hash never substitutes for exact byte equality. Default limits: 4 MiB cached representatives, 32 MiB cumulative raw reads, 1 MiB per image, 4096 comparisons, 12000 objects. Adapter memory and graph storage are not covered by cache limit. Nineteen mock-data tests executed successfully in JS runtime. Reproduce: node --input-type=module -e "import {testPlanner} from './src/core/experimental/pdf-r2/plan.mjs'; console.log(await testPlanner())"

## Gates still open
No graph mutation, raw QPDF extraction adapter, safe reference rewrite, independent output validation, or R1 integration exists yet. Protected-document admission must occur independently before any rewrite. R1 inventory currently requires identical global image-object geometry multiplicity, so it must not simply be disabled; a dedup-specific alias-aware validation gate is needed. QPDF pinned binary assets are absent in current runtime; direct GitHub git access fails DNS. Browser/Android and large-file memory tests pending. Do not promote to production.
