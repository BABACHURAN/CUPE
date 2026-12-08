# Alpha 6 unified codec suite — Android smooth grayscale, 2026-12-08

Two user-supplied reports, 04:03–04:04 UTC, reported device memory 4 GiB, 8 logical cores. Same fixed profile order, one session per resolution, synthetic gradient only. Eight runs complete (16 single-page batches); seven candidate PDFs and one full-resolution source supplied. All seven candidates open with two unchanged page rectangles, no PyMuPDF repair. Source full SHA-256 matched report; small source reconstructed from decoded predictor streams and canonical PDF grammar, exact source SHA-256 matched report. Compared all unique supplied outputs to respective original with MuPDF and PDFium at 100/300 DPI, both pages, grayscale Gaussian SSIM sigma 1.5 population covariance. Duplicate candidates verified by SHA-256, then reuse identical-file results. qpdf not installed in local analysis; no qpdf claim.

| Input bytes | Profile | Output bytes | Wall ms | Selected codec | Independent result |
|---:|---|---:|---:|---|---|
| 2897002 | adaptive-lossless | 41286 | 699.2 | Sub | exact |
| 2897002 | high | 41286 | 2112.5 | Sub | exact |
| 2897002 | balanced | 41286 | 1711.9 | Sub | exact |
| 2897002 | maximum | 38208 | 2420.1 | RGB JPEG | pass, worst PSNR 56.09728 dB, SSIM .997692407 |
| 20004333 | adaptive-lossless | 128183 | 7252.1 | Sub | report only, PDF absent |
| 20004333 | high | 128183 | 17222.1 | Sub | exact |
| 20004333 | balanced | 128183 | 15336.6 | Sub | exact |
| 20004333 | maximum | 51510 | 11676.5 | RGB JPEG | pass, worst PSNR 56.654394 dB, SSIM .998015165 |

Small Sub payload 19984 bytes per page vs plain 40011 (50.05% saving); full Sub 63432 vs plain 273874 (76.84% saving). Full resolution output 99.359% smaller than raw source, lossless modes preserve 2660x3760; Maximum uses 1240x1754 RGB JPEG (150 DPI), 99.743% reduction. Small Maximum JPEG 1024x1414 RGB, no upsampling. Full high/balanced JPEG candidates met local gate but larger than exact Sub; selected Sub, not quality rejection. Full high/balanced spend 2.37x/2.11x lossless time without saving. Small maximum 7.46% smaller than exact result; full maximum 59.82% smaller. All supplied candidates meet respective quality requirements on this smooth synthetic fixture; full adaptive-lossless output unsubmitted. Peak retained replacement counter 63432 B full lossless, not total RAM. No physical PSS, thermal, repeated timing, or cleanup evidence. No claim for ordinary PDFs.

Evidence SHA-256:
- small report 47519c89e4f94983f70cd0a84e3db24c379debae11d3038c20160a405f328be5
- full report f4624343c69849e7363824f98edc1d2faf5a108f01fa623b950adf9ef73704d8
- small original 02385eaceff1bbd479e83dfab7f212373203f295ab122215bd6b2ea0c4760a6e
- full original 06668ae346dbecf624d04e5637ca9215baf351bf9de95da720b5074e227ffe7e
- small lossless/high/balanced caafc67945536cfe5c8dc3b3ff2a723dac59d0f93e9da9532774034b8e9c4058
- small maximum 1fc6b7f3760efac254c86ae51a9ca6fb457ebfc3bb4897ea2275b5f72b8ee167
- full high/balanced e029d1673c6fbf8290f0c64812caa82e5159c3cb79f05b8012283e09d1d13d22
- full maximum 4cec46b7af40c12c5d8c6b161e3c423b9f6376b8e01c8533e617f6b741fb3d26

Next: size-first JPEG rejection before expensive full quality verification; retain exact Sub candidate if JPEG object cannot beat its size. Evaluate faster predictor selection and candidate reuse across profiles in lab (separate timing labels), not weaken quality thresholds. Remaining phone fixtures binary/faint small. No production change or general-PDF release claim.
