# CUPE PDF-R1 — isolated lossless compression redesign

Base C30 `b2b93373ef36075e910349ec4848c688034714a7`. Experimental branch only; no changes to existing compression engines, main, or Toolbox. The existing C19 multi-pass pipeline is not imported. The C30 transaction/worker lifecycle and existing JSON inventory inspector are reused. QPDF 12.2.0 pinned JS and WASM recovered from historical local research evidence; both SHA-256 hashes match the existing C30 pins. Assets are not redistributed in this commit.

## Architecture and decisions
- One worker and one QPDF instance per document; source is loaded once into MEMFS in the Node test adapter. Browser adapter uses MEMFS up to 4 MiB and WORKERFS above that, **not yet executed**. No repeated source document hashing or per-image extraction/recompression loop.
- Fast uses generalized lossless compression and object streams, without recompressing existing Flate streams. Balanced conditionally uses level 6 recompression if Flate encoded bytes exceed a provisional threshold. Maximum runs level 9 first and stops after the first smaller validated result; Fast is a bounded fallback when the strong candidate fails the size/inventory gate, not after an engine error. This replaced the initial dual-pass tournament after observed slowdown. It is not a guarantee that the result is the smallest of every possible encoding. No JPEG conversion, resampling, or implicit quality reduction. QPDF options follow its CLI documentation (https://qpdf.readthedocs.io/en/stable/cli.html).
- Source inspection/check, candidate check and inventory comparison, extra metadata and page-image descriptors, strict smaller-than-input gate. Protected features (including bookmarks/viewer preferences, annotations, forms, signatures, metadata and attachments) conservatively retain the original. Encrypted/unverified input rejects; no decryption or repair. Structural checks do not prove every PDF semantic property. Test-time renderer comparison is not included in browser runtime.
- 16 MiB input and 500 pages, 4 MiB metadata cap, provisional 256 MiB logical reservation including source/output allowance, 160 MiB observed WASM linear-heap limit checked between phases. Limits are **not** hard physical memory enforcement, and WASM/MEMFS/native memory can grow before a post-phase check. Deadline defaults to 60 seconds for worker run and terminates the worker on timeout or cancellation. Cleanup before transactional publication. This is deliberately not a 500 MB/1 GB engine yet.

## Final real QPDF tournament
Linux x64 Node v22.16.0; three rotated measured trials per mode, 10 synthetic fixtures. C30 reference uses its original protocol and command vectors but a Node MEMFS adapter with a fresh instance per phase; it is NOT a measurement of the old browser's cached WASM/WORKERFS route or C19. End-to-end benchmark wall times include worker creation, compression, validation and retirement, but not fixture reading or output hashing/writing. Final timings are medians, not performance guarantees. Synthetic raw scans intentionally compress well and are not representative of existing JPEG scans.

| Fixture | Input bytes | R1 maximum bytes | Reduction | C30 reference ms | R1 maximum ms | Time reduction |
|---|---:|---:|---:|---:|---:|---:|
| gray-flate.pdf | 110,209 | 42,755 | 61.21% | 248.10 | 195.91 | 21.04% |
| gray-raw.pdf | 1,849,799 | 17,404 | 99.06% | 201.82 | 168.39 | 16.56% |
| jpeg-24.pdf | 1,207,618 | 1,203,376 | 0.35% | 565.01 | 507.01 | 10.27% |
| mixed-40.pdf | 2,118,889 | 537,158 | 74.65% | 418.50 | 373.79 | 10.68% |
| gray-large.pdf | 12,329,912 | 113,040 | 99.08% | 624.07 | 504.75 | 19.12% |
| mono-340.pdf | 4,355,245 | 140,363 | 96.78% | 497.67 | 434.66 | 12.66% |
| vector-500.pdf | 1,846,145 | 326,714 | 82.30% | 1026.63 | 1011.46 | 1.48% |
| annotated.pdf | 2,118,409 | 2,118,409 | 0.00% | 216.62 | 207.81 | 4.07% |

Maximum matched the old level-9 reference size on all seven normal fixtures and retained annotated PDF bytes unchanged. The JPEG reduction was only 0.35%; no claim of improved compression ratio against the reference. 120 synthetic executions: 96 accepted, 24 expected encrypted/truncated rejections. Every accepted job had zero remaining tracked reservations and live workers. Peak observed WASM linear heap for the seven Maximum fixtures was 16.4375 MiB (NOT total RSS/PSS; excludes filesystem buffers and runtime). Three repeats were not hours-long stability testing.

Independent verification of trial-zero outputs: PyMuPDF at 96 DPI, all pages; 4,264 page comparisons across all four configurations, of which 3,198 use PDF-R1. Zero differences in rendered pixel hashes, decoded image sample hashes, extracted text, page geometry and metadata. Annotated files byte-identical. Other repeats validated structurally and output sizes checked, not every repeated output independently rendered. Raw synthetic input/output hashes are in `r1-results.json`.

## Real-world holdout (private local input)
A previously compressed 340-page PDF (9,983,533 bytes), not its uncompressed original. Three trials/config. C30 reference median 732.31 ms; R1 Maximum 453.22 ms, approximately 38.1% less elapsed time. R1 deliberately retained original due to `/Outlines` and `/ViewerPreferences`; C30 also retained original. All 12 outputs were byte-for-byte identical to input. No improvement in size, and the earlier protection decision means it is not a comparison of equal compression work. Source, hashes and content of this private holdout are not published; aggregate results only.

## Regression and reproducibility
242/242 passed, zero failures/skips, including 230 historical tests and 12 new safety tests (real QPDF, repeated compression, asset tampering, protected input, encrypted/truncated, oversized input, cancellation, real timeout, rollback). Ran under unprivileged Linux account. Source-only research lab added, JavaScript syntax checked; browser execution, WORKERFS, mobile RAM, long-run stability, production release and actual uncompressed Apollo PDF comparison are pending. For future size improvement, evaluate exact image dedup and predictor transforms independently, and explicit opt-in lossy modes only after quality gates. Do not loosen protected-feature admission until semantic preservation tests pass.

From repo root (requires Node 22+, Python, Pillow and PyMuPDF):
```
D=src/core/experimental/pdf-r1
python "$D/fixtures.py" /tmp/cupe-r1-fixtures
export CUPE_QPDF_ASSETS=/path/to/pinned/assets
# qpdf.cjs must be exact qpdf.js bytes, qpdf.wasm exact pinned WASM bytes
export CUPE_PDF_FIXTURES=/tmp/cupe-r1-fixtures
node --test "$D/r1.test.mjs"
CUPE_ROUNDS=3 node "$D/benchmark.mjs" "$CUPE_PDF_FIXTURES" /tmp/cupe-r1-results
python "$D/verify.py" "$CUPE_PDF_FIXTURES" /tmp/cupe-r1-verify.json /tmp/cupe-r1-results
node --test src/core/experimental/*.test.mjs src/core/experimental/scanner/*.test.mjs tests/*.test.js benchmarks/competitive/*.test.js benchmarks/packed-pdf/*.test.js scan-lab/*.test.js "$D/r1.test.mjs"
```
Local browser lab (unverified): `python3 -m http.server 8080` then open `http://localhost:8080/src/core/experimental/pdf-r1/`. Select both local pinned assets or use pinned remote fetch; secure context required. No PDF upload. No live deployment.
