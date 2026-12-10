# PDF-R3 initial research

Bounded range reader and page grouping: 169565fb64ba2d19bfa878362be7be401faf41e4. 21 mock-adapter JS checks passed, including virtual 1 GiB tail addressing (not a real 1 GiB PDF), cancellation, budget limits, and complete grouping of 500 synthetic page estimates. Returned buffers are caller-owned; no physical memory cap. Actual Blob/File adapter, PDF graph extraction and writer integration remain untested.

## Native split/merge feasibility
Fresh Linux native PyMuPDF 1.26.7 single trial per configuration on R2 mixed-500.pdf (22,463,449 bytes, 500 pages, 25 distinct encoded image payloads). Each mode ran in its own subprocess, peak process RSS includes Python and library baseline. Direct mode uses save(garbage=4, deflate=False); split modes insert page ranges into temporary PDFs and then insert all parts into a final document and save with the same options. Timings include split/merge and temporary-file cleanup, exclude verification. Temporary bytes are sum of intermediate PDF sizes, not peak disk capacity.

| Pages/group | Groups | Wall ms | Peak RSS KiB | Output bytes | Temporary bytes |
|---:|---:|---:|---:|---:|---:|
| Direct | 0 | 56.28 | 185928 | 1190320 | 0 |
| 16 | 32 | 218.62 | 189256 | 1190320 | 22408039 |
| 32 | 16 | 111.72 | 192456 | 1190320 | 17713993 |
| 64 | 8 | 90.50 | 195656 | 1190320 | 9005081 |

2000 page comparisons passed: default 72 DPI render pixel hashes, encoded image stream hashes, page rectangles, extracted text. The source is simple synthetic content, not complex PDF semantics. No phone or browser measurements.

Decision: do not promote naive split/merge. All chunked variants were slower and had higher observed peak RSS than direct mode in this single fixture. A final accumulating merge can negate bounded chunk processing. Investigate an incremental disk-backed writer, resource reachability, bounded index and global dedup with cancellation/cleanup, and compare on larger diverse fixtures before integration. No production or R1 limit changes. Pinned QPDF assets remain unavailable for browser validation.
