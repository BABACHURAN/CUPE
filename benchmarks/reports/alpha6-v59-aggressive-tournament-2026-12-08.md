# V5.6–V5.9 canonical compression tournament — 2026-12-08
Source f36ddfdee615dccb5346d9065070b1de47cdedc6. [CI 48057493625](https://github.com/BABACHURAN/CUPE/actions/runs/48057493625): 8/8 jobs passed. Rerun [48057901295](https://github.com/BABACHURAN/CUPE/actions/runs/48057901295): 8/8 passed. Actual disk-backed synthetic PDFs; not real-user corpus. Chromium on Linux, sampled process-tree PSS (KiB), not hard RAM bound or Android PSS. Single run per arm. Source SHA-256 in generated artifact manifest.
| Fixture | Input bytes | Output bytes | Wall ms | Sampled peak PSS KiB | Native exact pages | Render comparisons | Max error |
|---|---:|---:|---:|---:|---:|---:|---:|
| Mono | 3559150 | 467018 | 515.6 | 222310 | 8/8 | 22 | 0 |
| Resize | 3147278 | 1099742 | 401.9 | 197925 | 2/3 (one guarded resize) | 12 | 2 |
| Dedup | 17307136 | 52864 | 434.5 | 198696 | 12/12 | 30 | 0 |
| Mixed | 4658664 | 240844 | 387.9 | 199490 | 8/8 | 22 | 0 |
| Unique gray GiB | 1080222199 | 26006749 | 19090.2 | 322776 | 108/108 | 222 | 0 |
| Repeated gray GiB | 1080222199 | 280797 | 8486.8 | 270297 | 108/108 | 222 | 0 |
| RGB 500MB | 503334761 | 7836961 | 11645.6 | 281414 | 40/40 | 86 | 0 |
| Truncated | retained | original | see raw artifact | see raw artifact | n/a | n/a | n/a |

Canonical 1 GiB unique source: 54 batches, all 108 exact Flate, 97.59% reduction. Repeated: 54 batches, 1 exact Flate +107 dedup references; this extreme savings is deliberately repetitive synthetic data. RGB: 20 batches, 40 exact Flate. Mono: 1 G4, 6 exact Flate, 1 retained. Mixed: 4 exact Flate, 1 packed Flate, 3 retained. Resize: 1 resize-guarded, 1 exact Flate, 1 retained, worst PSNR 50.3417 dB, SSIM .99489047. All other modified fixtures matched native pixel samples and tested renders exactly; both MuPDF/PDFium at 100 DPI all pages and 300 DPI on first/middle/last. Original geometry/text preserved. QPDF structural check passed. Actual output released from OPFS after capture. No claim arbitrary 1 GiB PDF parsing or market superiority.

Combined lab published snapshot 6443307f7bf4a8a1fa6af7d3b0749ac5b4c01bfa: https://babachuran.github.io/CUPE/labs/alpha6-v59-r1/benchmarks/real-pdf-v59/. General V5.4 batch route validated separately, latest ordinary-PDF mono extension still being tested. V6.0 integration commit e38f23eb1447809834f28c1100391592240ce39c uses only passing canonical/V5.4 routes; integration tests submitted in f099ece9a041c797966a7fe8ea5ab278cb391681. Split ERL Forms remain quarantined. Toolbox production untouched.
