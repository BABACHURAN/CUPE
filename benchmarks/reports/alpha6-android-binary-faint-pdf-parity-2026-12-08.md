# Alpha 6 Android binary/faint independent PDF validation — 2026-12-08

Follow-up to alpha6-codec-suite-android-binary-faint-2026-12-08.md. Eight actual compressed PDFs supplied, all opened in PyMuPDF without repair, two pages each, MediaBox/page rectangle 595.2 x 841.92 pt, one DeviceGray FlateDecode image per page, 2660x3760. Binary 1 bit, faint 8 bits. Each category's four files byte-identical by SHA-256. Source reconstructed from decoded streams (binary unpacked row by row, padding excluded, values 0/255) and original canonical PDF grammar. Both reconstructed source sizes 20,004,333 B; SHA-256 matches respective phone reports exactly.

| Fixture | Output bytes | Source SHA-256 | Output SHA-256 |
|---|---:|---|---|
| binary | 18319 | b31aba09f1abec4a93c043d881002e11b9d5a23c81df2aa396d2a8d7ae9d1e62 | abf6d9053d2846be519dd0e7ffe6109253e4e8ea5292e346236b9ae98876774b |
| faint | 6062003 | df991ac366aace141c13bb42f014ece036b9eef54270f24cc115e6ba4e4789e6 | f170e084251cd7444556a804091920533b14bb7321a29542d720dc46215750cd |

All 16 independently executed page-render comparisons (2 unique PDFs x 2 pages x 2 DPI x 2 renderers) exact: MuPDF and PDFium, grayscale, 100 and 300 DPI. Within each renderer the source and candidate dimensions and samples identical. MuPDF raster dimensions 827x1170 and 2480x3508; PDFium 827x1170 and 2481x3508. Remaining six uploaded outputs have identical whole-file hashes to tested representatives. Thus all eight uploaded outputs pass the exact render gate, not eight independent unique candidate renders. qpdf unavailable locally; no qpdf claim. No raw PDFs or reconstructed source files published.

Combined phone codec suite: six unique sessions, 24 completed engine executions, 48 page batches. 22 supplied outputs independently checked across the three upload groups (7 noise + 7 smooth + 8 binary/faint): 21 pass their respective quality gates, small noise Balanced rejected; two missing output PDFs (small noise Maximum and full smooth adaptive-lossless) report-only. Exact rendering proves these synthetic outputs, not general PDF compatibility. No OS-level RAM, thermal, repeated timing or new safety stress data. Production unchanged.

Next research: size-first JPEG rejection, early detail rejection, bounded alternate DPI/quality and faster binary classification; automatic MRC segmentation and real document validation. Preserve quality floors and immutable v1 lab. No further repeat of these fixtures needed for this initial evidence stage.
