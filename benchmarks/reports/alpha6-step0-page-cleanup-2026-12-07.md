# Alpha 6 Step 0 — per-page cleanup diagnostic (2026-12-07)

## Method
[CI run 47788940763](https://github.com/BABACHURAN/CUPE/actions/runs/47788940763), job 146526064847. Pinned Toolbox revision 5624c662bf3d7289bf19c4ed0b282301d2525ed2, synthetic 100-page scan, 64,724,204 input bytes, 300 DPI grayscale JPEG. Balanced 150 DPI / JPEG .75. Same hosted runner, separate browser server per session, two-page warmup per variant, measured order A/B/B/A. Baseline releases canvas per page; B additionally invokes PDF.js page.cleanup() after canvas release, with each return value checked. Output capture and independent verification outside active timing. Sampled Linux browser process-tree PSS, not instantaneous peak or physical Android RAM.

| Run | Variant | Wall ms | Sampled peak PSS KiB | Output bytes | Successful cleanup calls |
|---|---|---:|---:|---:|---:|
| 1A | Baseline | 14941 | 4294937 | 18663551 | 0 |
| 1B | Cleanup | 14591 | 956627 | 18663552 | 100 |
| 2B | Cleanup | 14372 | 954983 | 18663552 | 100 |
| 2A | Baseline | 14174 | 3990858 | 18663551 | 0 |
| Median A | Baseline | 14557.5 | 4142897.5 | 18663551 | — |
| Median B | Cleanup | 14481.5 | 955805 | 18663552 | — |

Median sampled peak PSS decreased 76.93% (about 3.95 to 0.91 GiB). Median wall time decreased 0.52%; two pairs are insufficient to claim meaningful speed gain. Output is one byte larger than baseline but both much smaller than input. All 200 measured cleanup calls returned true. Both pairs and warmup passed qpdf checks, page count and exact SHA-256 parity of extracted JPEG payloads. This is not byte-identical PDF output, full two-renderer raster verification, or proof of text preservation in raster mode.

## First-pair page checkpoints

Baseline (page:PSS KiB): 0:354200, 15:1405356, 30:1913372, 45:2434605, 60:2928017, 73:3381621, 86:3845561, 100:4294937.
Cleanup: 0:277837, 14:926219, 28:929171, 43:924663, 57:952487, 72:949583, 86:956627, 100:949883.
The page positions are approximate observed checkpoints, not exactly paired. Cleanup remains nearly flat after loading in this workload; this supports retained page resources as a major contributor to cumulative growth. It does not prove the specific retained allocation type or that all remaining memory is bounded independently of file size.

## Evidence
[Raw evidence artifact 16045383260](https://github.com/BABACHURAN/CUPE/actions/runs/47788940763/artifacts/16045383260), including JSON, events, fixture manifest and SHA256SUMS. This report transcribes verified CI logs; raw evidence is archived in CI, not checked into Git. [Regression CI 47788940317](https://github.com/BABACHURAN/CUPE/actions/runs/47788940317) passed.

## Next gate
Test cleanup variant at 250 and 500 pages, verify output independently, then staged physical Android testing. Do not reintroduce the known crashing baseline solely to establish a comparison. Determine residual source-size, output-size and serialization memory growth before choosing incremental parser/worker architecture. No claims about 500-page cleanup success, mobile memory savings, 2 GB support, mixed-document parity or universal safety yet. No production or main branch changes, and historical release tags unchanged.
