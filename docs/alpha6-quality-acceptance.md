# Alpha 6 quality-first acceptance policy (research, 2026-12-07)

This protocol is separate from the memory diagnostics. No quality mode has been approved for release. The same-input cleanup/transfer experiment checks that memory changes do not alter the existing raster output; that is not a comparison with the original PDF.

| Mode | Proposed candidate | Minimum PSNR | Minimum SSIM |
|---|---|---:|---:|
| Lossless | Preserve content and structure; no rasterization | Exact pixels | Exact pixels |
| High | 300 DPI, JPEG 95% for eligible scans | 35 dB | 0.98 |
| Balanced | 150 DPI, JPEG 75% for eligible scans | 30 dB | 0.95 |
| Maximum | 110 DPI, JPEG 60%, explicit opt-in | 25 dB | 0.90 |

Floors are proposed research acceptance criteria, not measured guarantees. Apply to every page in each renderer at 100 and 300 DPI, and to known fine-text, fine-grid and faint-stroke regions in detailed synthetic fixtures. RGB PSNR and channel-averaged Gaussian SSIM; identical pixels are represented by exact=true, PSNR=null (infinite). Do not average away a failing page or region. No automatic threshold relaxation. Quality assessment precedes performance claims. On rejection the policy must return original byte-identically (or a previously validated smaller candidate); the research harness reports eligibility/rejection only, not production integration. Candidate must be no larger than source. A valid but unchanged result may be the original; no compression improvement is implied.

All modes: qpdf structural check, page count, physical dimensions, page-by-page raster comparison to original using independent MuPDF and PDFium, and exact extractable text via pdftotext. Lossless release gates also include links/bookmarks, forms/annotations, metadata, page rotations, encryption/signature handling, unsupported-feature fallback, cancellation and resource bounds. These structural features are NOT comprehensively tested by the first quality lab. High-quality scan-only experiments do not authorize whole-page rasterization of text-bearing PDFs: the mixed fixture is a negative control and must be rejected. Source self-comparison is a positive control only, not a successful lossless compression implementation.

The two-page detail fixture includes fine printed text, ASCII equations, thin colored graph lines and synthetic faint strokes; not real handwriting. A real-world readability review of handwriting, formula subscripts, faint marks and scanned diagrams remains mandatory. Metrics do not guarantee semantic readability. Future image-object recompression should retain text/vector objects rather than flattening pages. Until supported input inspection and full release gates pass, no production quality preset is approved.

CI stores per-page/per-region metrics, output rejection reasons, file hashes and dependency versions. These are quality-only tests; incidental harness timing is not a benchmark. External validators are test-only and no new runtime dependencies are introduced.
