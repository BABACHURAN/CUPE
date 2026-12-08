# Alpha 6 unified codec suite — Android binary and faint-detail reports, 2026-12-08

Three user-uploaded JSON files parsed directly. Two binary reports are byte-identical (same timestamp and SHA-256), so only two unique sessions counted. Both full-resolution 2660x3760, two-page, 20,004,333-byte synthetic fixtures, browser deviceMemory 4 GiB, 8 logical cores. Fixed profile order, single session per fixture, no repeated statistics. All eight executions complete, 16 contiguous single-page batches, each changed image count 2. No PDFs uploaded for these sessions: source hashes and exactness are engine-reported, not independently verified. No OS PSS, temperature or cleanup measurement.

| Fixture | Mode | Output bytes | Wall ms | Selected per-page codec |
|---|---|---:|---:|---|
| binary | adaptive-lossless | 18319 | 8000.5 | packed-exact |
| binary | high | 18319 | 4260.7 | packed-exact |
| binary | balanced | 18319 | 6887.9 | packed-exact |
| binary | maximum | 18319 | 3437.8 | packed-exact |
| faint | adaptive-lossless | 6062003 | 7819.2 | plain |
| faint | high | 6062003 | 20895.8 | plain |
| faint | balanced | 6062003 | 15066.6 | plain |
| faint | maximum | 6062003 | 13663.1 | plain |

All engine exact flags true. Binary raw source reduction 99.9084%, compression ratio 1092.0x, plain image payload 27866 B vs packed 17157 B (38.43% smaller), peak retained replacement payload 8581 B. All profiles skipped JPEG for exact binary. Same output lengths do not independently prove byte identity. Timing variation despite same codec is uncontrolled, no speed ranking. Faint reduction 69.697%, peak retained replacement payload 3030794 B. These counters are not process RAM.

Faint JPEG diagnostics worst over both pages:
| Profile | PSNR dB | Mean tile SSIM | Min detail tile SSIM | Required detail floor |
|---|---:|---:|---:|---:|
| High | 30.89328 | .9682313 | .5289617 | .90 |
| Balanced | 29.21763 | .9609288 | .4421882 | .80 |
| Maximum | 25.38655 | .9339430 | .0614866 | .65 |

All JPEG candidates rejected, exact Flate fallback selected. Maximum passes global local PSNR/mean tile thresholds but fails detail floor dramatically. Do not weaken detail guard to chase file size. Need automatic segmentation and real handwriting tests. Size-first JPEG rejection, bounded alternate resolution/quality and fail-fast detail checks recommended next, not implemented here.

Combined with previous noise and smooth reports: six unique physical sessions, 24 completed engine executions, 48 page batches, four synthetic fixture categories; prior independent small noisy Balanced rejection remains. Small binary/faint not physically tested in these uploads; full resolution tested instead. No production integration. Request one binary and one faint output plus corresponding original if possible; deterministic reconstruction may allow source hash verification, but no render validation claimed here.

Evidence SHA-256:
- 1796702860517 faint: 29dd5364e6a804f4fe1da45f062197be264d8af23a33c372327d2228f56d55c3
- 1796702773990 and 1796702756103 binary duplicate: 8bbdb44f4569945fcb53ec03ec9dbca07887aa87585407933fedc6028c0f3a23
- reported binary source: b31aba09f1abec4a93c043d881002e11b9d5a23c81df2aa396d2a8d7ae9d1e62
- reported faint source: df991ac366aace141c13bb42f014ece036b9eef54270f24cc115e6ba4e4789e6

Raw uploaded files not published.