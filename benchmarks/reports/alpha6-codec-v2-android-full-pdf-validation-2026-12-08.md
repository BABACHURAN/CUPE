# Alpha 6 codec v2 — full-resolution Android retry validation, 2026-12-08

Two repeated physical Android sessions (04:45–04:47 UTC), 4 GiB browser memory hint, 8 logical cores. Faint all four profiles and noise maximum only. Five completed executions, ten single-page batches. Four supplied lossy PDFs match report output bytes and per-page compressed stream lengths. All retain two pages, 595.2 x 841.92 pt page rectangles and one 2660x3760 8-bit DeviceRGB DCT image per page; MuPDF opens without repair, both renderers open, empty text preserved. No claim of true grayscale JPEG. Original canonical PDFs reconstructed from previous verified V1 full lossless Flate image streams, each 20,004,333 bytes, SHA-256 exactly matches new reports.

## Independent results
32 page-render comparisons: 4 candidates x 2 pages x 2 renderers (MuPDF/PDFium) x 100/300 DPI. Grayscale PSNR and Gaussian SSIM sigma 1.5 population covariance, computed with overlapping strips and 5px global border exclusion. Worst across comparisons:
| Pattern / profile | Bytes | Wall ms | PSNR dB | SSIM | Max pixel error | Aggregate gate |
|---|---:|---:|---:|---:|---:|---|
| noise maximum | 1640032 | 12623.1 | 43.577426 | .9688353045 | 23 | pass |
| faint high | 2677475 | 20864.7 | 43.637751 | .9904635348 | 19 | pass |
| faint balanced | 1425997 | 21747.3 | 43.570943 | .9883678677 | 19 | pass |
| faint maximum | 932567 | 15513.8 | 43.549676 | .9873397252 | 20 | pass |

Faint lossless report only in this repeat: 6062003 B, 7821 ms; same size as previous independently validated V1 exact output, not a new uploaded file. Four lossy outputs same lengths and local metrics as earlier V2 sessions. No earlier full lossy PDF hashes to compare, do not claim repeat byte identity. Timing uncontrolled; noise maximum 21.5143 -> 12.6231 s across two sessions; faint high 22.4803 -> 20.8647, balanced 19.6123 -> 21.7473, maximum 18.0391 -> 15.5138. Not a controlled speedup.

## Targeted faint-mark verification
Use fixture generator's faint rows y=137,274,...,3699, x=400..2260 (strict 15%-85% span), exclude source center <=200 or either immediate neighbor <=230. 48,867 + 48,880 = 97,747 selected native pixel positions, source contrast mean of adjacent row levels minus center, measured from MuPDF decoded native images. Source contrast sum 2,150,245.5. High contrast sum 2,163,270.5, zero nonpositive positions, min contrast 12, worst contrast loss 9. Balanced sum 2,131,877, zero nonpositive, min 6.5, worst loss 15.5. Maximum sum 2,102,601, THREE nonpositive positions (2 page1, 1 page2), min -5.5, worst loss 26.5. Average contrast retained ~100.61%, 99.15%, 97.78%. The maximum output passes aggregate floors but fails strict positive-contrast preservation on this targeted synthetic test. Do not claim perfect faint mark preservation, do not promote maximum for detail-critical documents. High/balanced retain positive contrast on sampled positions, not all real-world marks. Add low-contrast line/edge checks with regression fixtures before production. This mark test is an additional targeted research diagnostic, not previously established aggregate gate.

## Evidence
- faint source df991ac366aace141c13bb42f014ece036b9eef54270f24cc115e6ba4e4789e6
- noise source 6d7b64ce05d8264a0afe3c7ba75b9227131057400565dd824cf385441eef30bc
- faint report e593905d7895208a6383a42bac64196b95df7b73b252a70bf3b6c53592f4359c
- noise report 1bfd7848d05fa99f7f4b9495cfc55029a5e3b027bf57dd039c0c7f4a7a3a64d4
- faint high c74fc28035a4244d3616047442dd0c18cf07c6b7138e4939fe7105f27d1ce41d
- faint balanced 558207a104b55c46e5ac29ac5d6bb02b0c73c5d4098352238295d78d4fbd8458
- faint maximum fb48271c6493f03a761159776affc2cb4fd7f167aa89bc328c4a8ab796ffabf5
- noise maximum 96d16cc230a9af74d3bb8c5298a2b023a95770cdbcda75cb3f145743d32e9242

V2 cumulative 10 sessions (8 initial + 2 repeats), 37 completed executions, 74 batches. Nine supplied unique V2 PDFs independently pass aggregate checks (5 small and 4 full). One full faint maximum targeted detail defect as above. qpdf unavailable locally; actual Android PSS, real documents, general parser and mobile MRC pending. Freeze V2 as research baseline with documented defect, not production-ready. No raw files published, no production/runtime changes.
