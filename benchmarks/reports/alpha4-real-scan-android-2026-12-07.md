# Alpha 4 — first real-document Android scan results (2026-12-07)

Three user-supplied JSON reports recomputed from all raw rounds. Chrome 158 mobile, browser-reported deviceMemory 4 GiB, eight logical CPUs, scheduler backend. Source JPEG dimensions 3072×4080, encoded size 2,650,836 bytes in all three sessions; matching dimensions and sizes are consistent with repeated tests of one photo but no input hash is recorded. Radius 15, k 0.2, R 128, algorithm budget 64 MiB, decode budget 128 MiB. Reports complete. No discarded samples.

| Session | Warmup/measured | 4A median ms | P32 median ms | Y16 median ms | Paired 4A/P32 | Decode + grayscale ms |
|---|---:|---:|---:|---:|---:|---:|
| Compare 1 | 1/2 | 569.55 | 345.00 | — | 1.65114 | 404.70 |
| Y16 only | 1/2 | — | — | 521.75 | — | 319.10 |
| Compare 2 | 1/4 | 571.95 | 342.50 | — | 1.67327 | 341.00 |

P32 wins all six measured paired comparisons. Paired throughput gain 65.11–67.33%; ratio-of-medians latency reduction 39.43–40.12%. Y16 was run separately; not a paired speed comparison. All measured P32 timings 338.3–348.7 ms; first warmups 357.9 and 420.8 ms. The pipeline includes thresholding and PNG encoding, excludes photo decode, grayscale conversion, preview and verification. Illustrative sum of median pipeline time and the single recorded decode/grayscale time in compare 2: 912.95 ms (4A) versus 683.50 ms (P32); not measured end-to-end latency. No PDF assembly measured.

| Metric | 4A | Y16 | P32 |
|---|---:|---:|---:|
| Reported output PNG bytes | 283460 | 283460 | 206169 |
| Tracked pipeline bytes | 12598293 | 113685 | 117674 |

P32 output size falls 27.27% relative to the 8-bit output, versus 82.59% in the synthetic shadowed fixture. Tracked allocation falls 99.07% vs 4A. The reported decode working-set estimate is 121,737,940 bytes (about 116.1 MiB), not actual measured physical RAM. Native queues, input, output, preview and other browser overhead are excluded from pipeline accounting.

All six measured comparisons and two warmup comparisons passed: 75,202,560 measured and 100,270,080 total decoded pixel comparisons, zero mismatches. Single-engine Y16 does not independently compare pixels. Two image attachments received by the reviewer are byte-identical resized RGB images (1157×1536, 228292 bytes), not original full-resolution binary PNGs, so they cannot independently establish original bit depths or full-resolution parity. Visual review: legible writing, bright page, background speckling and some faint/broken thin strokes. No original color photo supplied for quality comparison. Do not equate exact algorithm parity with perfect document restoration.

## Decision
P32 passes initial real-photo speed and parity validation for this single apparent source on this phone. Alpha 4 remains experimental. Test varied photos (low light, printed text, low-contrast pen) and physical Android RAM before promotion. Preserve existing threshold math for exact mode; optional cleanup/cropping must be separate and explicitly selected. Next engine milestone is direct packed binary PDF embedding, rather than more scanner micro-optimization. Production and published tag unchanged. User photos and raw reports are not uploaded to repository.

[Published prerelease](https://github.com/BABACHURAN/CUPE/releases/tag/v0.2.0-alpha.4) · [Release CI](https://github.com/BABACHURAN/CUPE/actions/runs/47740278431).

## Graphs and reproducibility

![Real document pipeline medians](assets/alpha4/real-scan-latency.svg)

![Six individual speedup pairs](assets/alpha4/real-scan-rounds.svg)

![PNG output size comparison](assets/alpha4/png-reduction.svg)

[Measured and warmup rounds CSV](alpha4-real-scan-rounds.csv). Reinspection confirms that both received attachments are WebP RGB, despite their .png filenames. Their bytes match, SHA-256 a546b80d448ea73b9efd8ea6294ee0b6191cf86be457878c792b66dfa0941c91. No original output files or photo published.

[Consolidated release evidence](alpha4-release-report.md).
