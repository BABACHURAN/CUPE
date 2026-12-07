# Alpha 5 Build 1 — Android real-photo and multipage validation (2026-12-07)

Source: eight user-exported `alpha5-build1-validation1` JSON reports and two real-photo PDF outputs, mobile lab package from [CI run 47759660332](https://github.com/BABACHURAN/CUPE/actions/runs/47759660332). Chrome 158 Mobile on Android, browser-reported deviceMemory 4 GiB, 8 logical processors; installed RAM and model not independently verified. All at 300 DPI. Frozen writer blob SHA `95af4071fe20476793c98502c331402a3b6aa578`.

## Results

| Mode | Pages | Resolution per page | Compared pixels | Prepare + scan ms | Materialized PDF ms | PDF bytes | PNG bytes | Peak tracked scanner bytes/page |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| Real JPEG | 1 | 3072×4080 | 12533760 | 796 | 60.9 | 206719 | 206169 | 117674 |
| Real JPEG | 3 | 2160×3840 | 24883200 | 1615.5 | 99.4 | 355470 | 354045 | 102031 |
| Synthetic | 10 | 1500×2000 | 30000000 | 3393.2 | 102.2 | 42594 | 37435 | 90894 |
| Synthetic | 30 | 1500×2000 | 90000000 | 8662.8 | 310.6 | 127383 | 112363 | 90894 |
| Synthetic | 50 | 1500×2000 | 150000000 | 13792.8 | 391.6 | 212311 | 187323 | 90894 |
| Synthetic | 100 | 1500×2000 | 300000000 | 27124.7 | 660.7 | 424677 | 374738 | 90894 |
| Synthetic | 10 | 3072×4080 | 125337600 | 11766.6 | 146.8 | 120853 | 115683 | 117674 |
| Synthetic | 50 | 3072×4080 | 626688000 | 53870.9 | 481.5 | 603605 | 578567 | 117674 |

All eight sessions complete; all 254 page records checked for counts, dimensions, pixel totals and zero mismatches; source PNG byte totals reconcile. Total **1,359,442,560** compared binary samples (includes repeated fixtures across workloads), zero reported mismatches. Preparation includes actual image decode/grayscale for photos or generation for synthetic fixtures; PDF timing includes Blob materialization, not verification, disk write or complete UI wall time. One session per workload; no comparative baseline for these sessions. Synthetic fixtures are deterministic shadowed pages with per-page markers, not representative real-document sizes. Tracked scanner bytes are not total physical RAM.

![Multipage PDF materialization](assets/alpha5/android-validation-scaling.svg)

## Real-photo inspection

The single original JPEG was 2,650,836 B; the three JPEGs totaled 3,600,826 B. Binary PDF output is 92.20% and 90.13% smaller respectively; binarization is lossy relative to the original color photo. Both supplied PDFs independently inspected with Poppler pdfinfo/pdfimages: PDF 1.4, correct 1 and 3 pages, one gray 1-bit image per page, original reported dimensions and 300×300 PPI, exact file sizes matching their JSON. Visual review: handwriting and equations generally readable, some background noise, one sideways graph with faint lines/labels. No original photos supplied for independent visual fidelity comparison. Exact sample parity concerns the P32 binary output, not original photo fidelity; independent real-photo inspection verifies structure, not parity against original P32 files.

## Evidence integrity

Original uploaded JSON SHA-256, in table order:
- 1: `79e7b80ea5d397f8362103210a36cd44395bc2bc49cc993dbf2c4587ff7ca415`
- 2: `aacd91a7a4c06de603c250884229612fc54f044438b833026e3ffd5a291d7171`
- 3: `9dbdc673b2b4f1611569e936456c69395e36acea6eae65161d6afbe745057b5f`
- 4: `6dff3baea81f6c80448cb60c2ab4759d32fd5a2e0a26a086e6dd3a3503b95df3`
- 5: `8faae7110d3442ba353c40cf9ea23e71217c8b47108dd10dd5d4a046c6d0fb6b`
- 6: `20c36f5ed6ef93ee9dd4406687379fd2bd3b54faa8784f7b7dc4b6f4e730a4d5`
- 7: `f8568c54f605ba8963e3f448d80ac0b276054e9f099e6ad44fc79f276a96f8f0`
- 8: `d12c0bcf1bd2257ffe8e1de953e16858da8b523312bd6544b4061bf31c1c4758`

Private raw reports and personal document images are not distributed. This is an aggregate record, not a replacement for raw data. Independent cloud extraction and rendered-center checks are documented separately. No additional physical RAM samples taken; 2 GiB devices, 100 full-resolution camera pages, diverse photo quality, cancellation under sustained load, production integration and general PDF compression remain unverified. This evidence supports an experimental binary PDF prerelease only.
