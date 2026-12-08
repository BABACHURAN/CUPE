# Alpha 6 codec suite v2 — independent Android small PDF validation, 2026-12-08

Five supplied PDFs inspected and matched by byte size and embedded image geometry to V2 SMALL 1024x1414 fixture reports, not full resolution. Both source PDFs reconstructed from lossless Flate streams (previous noise lossless and supplied faint lossless) using the original canonical object grammar; 2,897,002 bytes each; source SHA-256 exactly matches respective phone report:
- noise d7d614e8f788e9d830e34285261e01c42f8f700117a41d14e1d503ae2b4d09bd
- faint 8714e27207e2ac1f70a2ebc24d29578258ad9ddfc667aef856ed100b3fc40ef9

All five PDFs open without PyMuPDF repair, two pages, same 595.2 x 841.92 pt page rectangles, one 1024x1414 8-bit image per page. Lossless uses DeviceGray Flate; four lossy use DeviceRGB DCT. 40 page-render comparisons (five candidates x two pages x two DPI x two renderers), MuPDF and PDFium grayscale 100/300 DPI, Gaussian SSIM sigma 1.5 population covariance. Worst metrics across all comparisons:

| Fixture/profile | Bytes | PSNR dB | SSIM | Max absolute pixel error | Disposition |
|---|---:|---:|---:|---:|---|
| noise maximum | 241177 | 41.116615 | .94141588 | 24 | pass |
| faint adaptive-lossless | 892465 | exact | 1 | 0 | exact pass |
| faint high | 393327 | 47.747295 | .98564868 | 8 | pass |
| faint balanced | 211597 | 46.488959 | .98263715 | 19 | pass |
| faint maximum | 139828 | 45.491520 | .98086514 | 23 | pass |

Additional targeted faint-mark check: fixture-worker.js at b720051eacbe26c7bca9abb7cb5657eb8cd108ff defines 22-level darkening on rows divisible by 137, x in 15%-85% span. Native decoded image samples evaluated on interior rows 137 through 1370, x154..870; source center >200 and adjacent rows >230 to exclude dark ink. 14,340 selected samples across two pages; contrast = mean immediate adjacent row luminance minus center luminance. Source average contrast 21.9850 levels. Candidate mean contrast: high 22.1431, balanced 21.8751, maximum 21.6368; lossless 21.9850. No nonpositive contrast at any selected sample in any of four faint candidates. Worst absolute reduction in individual contrast 11.0 high, 15.0 balanced, 13.5 maximum, 0 lossless. This demonstrates retention of these particular synthetic thin lines, not general handwriting preservation. Mark check uses MuPDF native decoded image, distinct from independent two-renderer aggregate checks. qpdf unavailable locally; no qpdf claim.

SHA-256 of supplied files:
- cupe-maximum (5).pdf: 5b8e44c9e134a0a3299ab6a3d04cb4469304eee4a30708e0d511379159e89c7f
- cupe-maximum (6).pdf: e5decb38878aa53b1580ef6b6649c91c501d297f702e12d572cd46fc76b940d4
- cupe-balanced (6).pdf: 44c396b9f574621d6a64316e54938f5d3c8567d8688814491f57d3277950044b
- cupe-high (6).pdf: d9ba886e01de7d85c4491c1f56acaf1f1cd9ae4f955f00d324d942909aa047c4
- cupe-adaptive-lossless (6).pdf: d91558e331d1f3b00fa9317ab532cefec8509c269c535e853c0c68cd9856f78a

Full-resolution new retry outputs (noise maximum 1640032 B; faint high 2677475 B, balanced 1425997 B, maximum 932567 B) are NOT among these files. Prior engine-reported metrics are not independent validation. Await matching outputs or reproduce the experiment explicitly as a separate desktop run. No raw files published, no runtime/production modifications.
