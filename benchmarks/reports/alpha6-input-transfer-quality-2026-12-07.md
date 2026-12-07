# Alpha 6 — input transfer and quality acceptance results (2026-12-07)

## Memory experiment
[CI run 47851601623](https://github.com/BABACHURAN/CUPE/actions/runs/47851601623), job 146741464121, commit 6fc5d58d435cd3bbab5f871fd889cf52eb67898a. Pinned Toolbox assets at 5624c662bf3d7289bf19c4ed0b282301d2525ed2. Synthetic 300 DPI grayscale scans, output 150 DPI JPEG .75. Same desktop runner, fresh browser per arm, one session per variant/size, reversed order for 500 pages. Two-page smoke excluded from measurements. PSS sampled, not instantaneous peak.

| Pages | Variant | Wall ms | Sampled peak PSS KiB | Output bytes | Input bytes remaining after load |
|---:|---|---:|---:|---:|---:|
| 100 | cleanup | 13630 | 956257 | 18663550 | not measured |
| 100 | cleanup + transfer | 13276 | 889702 | 18663552 | 0 |
| 100 | cleanup + transfer + early destroy | 13551 | 889820 | 18663552 | 0 |
| 500 | cleanup | 68823 | 1560758 | 93274408 | not measured |
| 500 | cleanup + transfer | 68403 | 1237089 | 93274408 | 0 |
| 500 | cleanup + transfer + early destroy | 67977 | 1234423 | 93274408 | 0 |

500-page combined candidate reduces sampled peak PSS 20.91% relative to cleanup-only in the same run and 91.95% relative to the historical crashed baseline (separate runner/session). Most of the improvement is attributable to removing the duplicate input copy in this experiment. Early teardown's additional difference is small; no statistically meaningful incremental gain or speedup established. Buffer detachment verified; production callers would need ownership/lifetime review to retain a safe original fallback. Both candidate variants passed full 100 DPI exact pixel parity against the cleanup reference in MuPDF and PDFium at 2, 100 and 500 pages. This establishes parity with the existing lossy output, not the original document. All workflow gates passed. No strict memory bound, physical Android measurement or production integration demonstrated.

[Memory evidence artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47851601623/artifacts/16074764542).

## Source-referenced quality experiment
[CI run 47852762440](https://github.com/BABACHURAN/CUPE/actions/runs/47852762440), job 146745525654, commit 8fb4ca0f55d9ad1fe459ca71cb9f57f2c167915e. Research-only lab, cleanup variant, two-page synthetic detail fixture (2,482,238 bytes) with small text, ASCII equations, colored fine grid and synthetic faint strokes. Every page and defined detail region evaluated at 100 and 300 DPI in MuPDF and PDFium. Worst values may come from different regions/renderers. Proposed floors are not universal perceptual guarantees.

| Profile | Candidate bytes | Worst PSNR dB | Worst SSIM | Text matches | Disposition |
|---|---:|---:|---:|---|---|
| Lossless self-control | 2482238 | infinite | 1 | yes | control passes, no compression |
| High 300 DPI .95 | 1592849 | 35.71716382797591 | 0.9812073390295194 | yes | eligible for further validation |
| Balanced 150 DPI .75 | 309784 | 23.750962371043677 | 0.7300323297373735 | yes | reject |
| Maximum 110 DPI .60 | 143394 | 22.4930199812368 | 0.6032529023038957 | yes | reject |

High saves 35.83%; Balanced saves 87.52% but failed fine-detail and full-page gates at 300 DPI; Maximum saves 94.22% but failed multiple fine-detail gates. Both rejected rather than relaxing thresholds. Mixed vector/text + scanned image negative control: input 651565 bytes, High candidate 1488098 bytes, worst PSNR 23.62189800218878 dB, worst SSIM .9735349392010105; text differs, candidate larger, rejected. Successful workflow means expected evaluation/rejection completed, not all profiles passed.

[Quality evidence artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47852762440/artifacts/16076046031). Reports transcribe CI logs; raw files and CI-generated hashes remain archived in artifacts and were not independently downloaded/rehashed here.

## Next gate
Retain cleanup + ownership transfer as research candidate. Evaluate adaptive scan compression without lowering resolution first, including 300 DPI JPEG quality search with existing quality floors. Preserve original on rejection; do not silently flatten searchable PDFs. Develop/test image-object recompression and output writer only on explicitly supported inputs; assess structural features and real-world readability before release. Measure High-mode memory on larger scans and validate on physical 4 GB and 2 GB Android devices. The current memory measurements apply to Balanced raster output only, not High quality. All work remains on the isolated research branch; main, Toolbox production and historical releases unchanged.
