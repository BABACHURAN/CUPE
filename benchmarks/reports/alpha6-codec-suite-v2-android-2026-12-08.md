# Alpha 6 codec suite v2 — physical Android report, 2026-12-08
Eight supplied JSON files parsed in full; eight distinct fixture combinations, all revision alpha6-codec-suite-v2, complete, browser deviceMemory 4 GiB, 8 logical cores. No PDFs supplied. Exactness and JPEG quality are engine reports only; no independent render/qpdf/Android PSS verification in this upload. Synthetic fixtures. V1 timings below from previously recorded Android reports; same reported source SHA-256 on six overlapping fixtures, separate sessions, fixed profile order, no randomized repeated runs.

## All V2 results
Times are wall seconds, bytes decimal. Columns order adaptive-lossless / high / balanced / maximum.
| Fixture | Output bytes (four profiles) | Wall seconds (four profiles) |
|---|---|---|
| noise small | 1299582 / 1299582 / 1299582 / 241177 | 1.7720 / 1.9880 / 2.0852 / 2.5050 |
| noise full | 8820611 / 8820611 / 8820611 / 1640032 | 5.5065 / 20.4697 / 19.3654 / 21.5143 |
| smooth small | 41286 / 41286 / 41286 / 38208 | 1.7077 / 2.9392 / 2.5930 / 2.6374 |
| smooth full | 128183 / 128183 / 128183 / 51510 | 7.8992 / 11.5974 / 11.5571 / 13.6073 |
| binary small | 2203 / 2203 / 2203 / 2203 | 1.4827 / 1.5048 / 1.5630 / 1.5928 |
| binary full | 18319 / 18319 / 18319 / 18319 | 4.5043 / 6.0110 / 5.6342 / 6.1851 |
| faint small | 892465 / 393327 / 211597 / 139828 | 1.4873 / 3.4363 / 4.2867 / 4.8108 |
| faint full | 6062003 / 2677475 / 1425997 / 932567 | 8.9682 / 22.4803 / 19.6123 / 18.0391 |

32 executions, 64 batches, 22 exact flags, 10 lossy outputs. Total engine wall time 241.3433 s. All outputs smaller than source. JPEG attempt records: 20 accepted, 12 early quality rejected, 8 local quality rejected, 8 size-first rejected, 4 duplicate-resolution skips. 8 successful alternate full-resolution JPEG attempts (both pages noise maximum and faint all three lossy profiles). Early rejection on faint full initial JPEG attempts after first 16 rows of 3760 (0.426% of rows), does not include encode time. Noise full initial high/balanced rejected after 80 rows; maximum after 320 and 2848 rows. Small noise balanced fixed via stricter +.003 SSIM proxy; returns 1299582 B instead of previously independently rejected 358128 B. Full smooth high/balanced skipped verification of larger JPEGs. Full binary uses packed-exact/ordinary Flate comparison only. No timing claim for small binary/faint vs physical V1, absent prior matching sessions.

## Matched V1/V2 timing
24 matched executions, V1 219.4929 s vs V2 221.1789 s (+0.768% time); 10/24 faster. Totals per fixture:
| Fixture | V1 seconds | V2 seconds |
|---|---:|---:|
| noise small | 16.878 | 8.350 |
| noise full | 64.152 | 66.856 |
| smooth small | 6.944 | 9.877 |
| smooth full | 51.487 | 44.661 |
| binary full | 22.587 | 22.335 |
| faint full | 57.445 | 69.100 |
Full smooth High 17.2221 ->11.5974 s (32.66% lower), Balanced 15.3366 ->11.5571 (24.64% lower). Full binary lossless 8.0005 ->4.5043 (43.70% lower); Maximum regresses despite same codec, uncontrolled variation. Full faint three lossy modes now actually encode full resolution after early rejection, extra time is tradeoff, not equivalent output timing. No statistically significant universal speedup claim.

## New full-resolution lossy outputs
Noise maximum 1640032 B (91.802% smaller than raw source; 81.407% smaller than V1 lossless fallback), worst local PSNR 41.1314, mean tile SSIM .94509938, detail .9720841.
Faint high 2677475 B (86.616% reduction), worst local PSNR 47.75345, mean .98689734, detail .97928957; balanced 1425997 B (92.872%), 46.52256/.98416699/.97007040; maximum 932567 B (95.338%), 45.56553/.98250191/.95852815. Faint maximum 84.616% smaller than V1 exact fallback. Full-resolution retry preserves image dimensions by design, but lossy, not exact. All four newly accepted full outputs require independent PDF quality and structure verification, preferably include original sources (or deterministic fixture reconstruction with matching hashes). Matching prior output lengths/metrics do not prove byte identity.
Peak retained payload unchanged in matched lossless arms, optional JS heap not physical PSS. No real-document parser or MRC phone implementation. Preserve v2 snapshot, do not promote before external validation.

## Evidence SHA-256 (JSON)
1796703982586 5059c8f10292b762a130c87399a24927c52f329b64c0e3b3f6b3f6d5b596f8a8
1796704083875 6ebd2da2a269bc83fde2d39a773289a810e6ad005a21b08dc2fc5b7f955c13c9
1796704140327 30afa20e9fd4be84d2eb01c139320677db3abff1effd92ad43ab260602a5389e
1796704175182 57a4cebb966752047da8100eeb9eeb04a88ef34da928612a07262c5ca3ee96cf
1796704257942 a45f48e1a8ea7d6fcbe5e79fd569b9747f613be71c42e269a63e7f9902773dcf
1796704291453 842027858b69b3096ae03072cdfa88ff0d3c0ba524801e6d9a108f4c2c534095
1796704311886 6898ad23f6cb5cf93f5484aedf0d07d1e0c31a8a772f09b6192bc3acb6737b29
1796704327636 68926974000aa866d978b9f58d3a1576efb2d68e0b36b41c51d3c25749858bbb
No raw user files published.
