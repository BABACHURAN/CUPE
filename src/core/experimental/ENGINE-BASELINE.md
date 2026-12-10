# Engine selection baseline (native, not browser)

MuPDF 1.26.12 via PyMuPDF 1.26.7 and Ghostscript 10.05.1; Linux x64. Regenerated all seven deterministic R1 normal fixtures and confirmed exact SHA-256 agreement with archived R1 inputs. Five fixtures completed exhaustive trial-zero checks; two 500-page fixtures completed sampled checks. Three fresh save runs per configuration. CUPE R1 numbers are archived QPDF WASM/Node results, not fresh measurements. PyMuPDF save uses garbage=4, deflate=True, use_objstms=1. Ghostscript pdfwrite uses no downsampling, explicit Flate filters and JPEG/JPX passthrough, duplicate-image detection, PDF 1.7. Neither configuration is a proof of general losslessness. Time is native save elapsed (GS includes CLI invocation; Python import excluded), unlike archived R1 worker lifecycle timing. Do not compare physical RAM: child RSS measurement may include inherited parent high-water marks; needs isolated runner.

| Fixture | Input bytes | R1 output bytes (archived) | MuPDF bytes / median ms | GS bytes / median ms |
|---|---:|---:|---:|---:|
| gray-flate |110209|42755|104578 / 3.3|77639 / 192.5|
| gray-large |12329912|113040|167607 / 289.2|202750 / 309.9|
| gray-raw |1849799|17404|25643 / 16.2|32543 / 158.4|
| jpeg-24 |1207618|1203376|1203184 / 3.3|1210849 / 165.6|
| mixed-40 |2118889|537158|564601 / 15.1|566551 / 227.3|
| vector-500 |1846145|326714|327724 / 410.5|487700 / 822.8|
| R2 mixed-500 |22463449|not tested|1121500 / 66.0|1277570 / 904.5|

First five: 186 pages per engine at 96 DPI, with decoded-image samples, text, geometry and selected metadata checked. MuPDF all passed. GS mixed-40 had 10 render mismatches; JPEG output larger than input. Other first-five checks passed. Large checks: 25 evenly spaced pages per file (render/text/page rectangle only, plus page count and selected metadata); MuPDF 50/50, GS 25/50 (vector-500 failed all 25 combined checks). Full large-file verification remains pending. Full initial run timed out before mono-340 and remaining R2 fixtures; no result claimed for them. Synthetic inputs only.

## Decision
MuPDF is the leading candidate for an integrated native baseline, not an approved replacement for R1. It offers built-in exact dedup and native fast saves, but existing R1 yields smaller raw/Flate outputs. First investigate selective Flate recompression and output streaming in upstream source, not rebuild the PDF parser. Require actual browser WASM execution and quality admission gates before integration. Keep original on no gain or failed validation. No changes to main, Toolbox or R1 runtime. Direct git clone failed DNS; upstream source not forked or modified. No actual 1GB PDF, Android RSS, Adobe, or Toolbox comparison yet. AGPL obligations require review before distributing modified MuPDF.
