# Real-world market benchmark — 2026-12-08
All 18 jobs in [run 48040814300](https://github.com/BABACHURAN/CUPE/actions/runs/48040814300) completed successfully as benchmark executions; this does not mean all output quality gates passed. Snapshot 2c4590a437b075fb57fab04e355befb10d52e80d. Toolbox production pinned to 5624c662bf3d7289bf19c4ed0b282301d2525ed2, instrumented compression core rather than full UI. Single desktop Chromium run per arm, not physical Android. Linux sampled process-tree PSS; missing samples reported as unavailable. Original-retained does not count as compression. Quality measured in MuPDF/PDFium at 100 DPI every page and 300 DPI five spread pages, grayscale; text and geometry checked. No color quality or OCR accuracy claim.

| Source | Arm | Output bytes | Wall ms | Sampled PSS KiB | Text preserved | Worst SSIM | High-quality gate |
|---|---|---:|---:|---:|---|---:|---|
| NASA 340p | CUPE exact | 9983533 | 1076 | 300693 | yes | 1 | pass |
| NASA | CUPE guarded | 9983533 | 1379 | 322904 | yes | 1 | pass |
| NASA | CUPE layered | 9983533 | 1315 | 276124 | yes | 1 | pass |
| NASA | Toolbox Light | 10743249 | 424 | 235685 | yes | 1 | pass |
| NASA | Toolbox Balanced | 4414653 | 11593 | 346457 | no | .347186 | fail |
| NASA | Toolbox Small | 2568683 | 7036 | 340837 | no | .347186 | fail |
| USGS 4p | CUPE exact | 1810869 (original) | 159 | unavailable | yes | 1 | original warning |
| USGS | CUPE guarded | 1810869 (original) | 130 | unavailable | yes | 1 | original warning |
| USGS | CUPE layered | 1810869 (original) | 141 | unavailable | yes | 1 | original warning |
| USGS | Toolbox Light | 1812983 | 222 | unavailable | yes | 1 | pass (larger) |
| USGS | Toolbox Balanced | 1033638 | 3768 | 514487 | no | .748969 | fail |
| USGS | Toolbox Small | 507989 | 1810 | 427423 | no | .728978 | fail |
| NACA 61p | CUPE exact | 6126770 (original) | 134 | unavailable | yes | 1 | original warning |
| NACA | CUPE guarded | 6126770 (original) | 120 | unavailable | yes | 1 | original warning |
| NACA | CUPE layered | 6126770 (original) | 168 | 222374 | yes | 1 | original warning |
| NACA | Toolbox Light | 6091054 | 155 | 220632 | yes | 1 | pass |
| NACA | Toolbox Balanced | 491576 | 2131 | 311756 | no | .047571 | fail |
| NACA | Toolbox Small | 298742 | 1815 | 321925 | no | .047571 | fail |

Sources: NASA 10,955,047 B SHA256 5563218d1e47166a5709d4d3072714c75fe928db0c14c37e1ee6b65c4df3c811; USGS 1,810,869 B SHA256 366310a0936932f5da34ffae13eafb4301c33758feb2cb80e6815f0ca941b977; NACA 6,126,770 B SHA256 ed7f7a0c24f95bf62c3a66868765f6f6a2b6430c4bd79299724fb001201c7d41. Source URLs and output hashes in job artifacts. All arms matched the respective source hash; all page counts and physical geometry matched at the tested tolerance. NASA 153,774 text chars, USGS 9,883, NACA 145,888. NASA exact path is QPDF reference fallback, not a custom image algorithm win. It yields 7.07% smaller output than Toolbox Light, but slower and higher sampled PSS. On NACA, Toolbox Light yields 0.58% savings; CUPE retains protected original. No overall winner. Raster outputs lose extracted text; very low worst-page SSIM on NASA/NACA warrants further investigation of rendering differences, not a general statement about all pages.

## Current research
V5.3 split ERL rejected after scaled rendering max error 109 at 150 DPI. V5.4 fused single-image adaptive route selected spatial tone on explicitly derived noisy predictor fixture: 317,411 B original, 270,581 B QPDF, 58,416 B custom; native max error 2, 0 locked changes. Run 48041525904 failed JPEG admission coverage before external quality stage; candidate not independently validated. JPEG fixture corrected in 12c6450a26ada61b671eca3e314f64acf164acf5. 41,428,799 B real handbook inspected and retained, not a large compression success. Adobe real-source output unavailable; no fabricated comparison. Toolbox production untouched.
