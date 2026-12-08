# Alpha 6 integrated codec research suite — 2026-12-08

Status: browser prototype committed, regression run [47972620451](https://github.com/BABACHURAN/CUPE/actions/runs/47972620451) passed; full suite [47972620538](https://github.com/BABACHURAN/CUPE/actions/runs/47972620538) pending at publication. No production integration or raised production limits. Versioned lab snapshot 0b985514e9261913ee192918a8c4d3f9f69eec32 on main d25bae2785c88c4227534b92aeeac5b744c216ea. Pages deployment not independently checked.

## Verified prior predictor results
[Run 47902775342](https://github.com/BABACHURAN/CUPE/actions/runs/47902775342), job 146919837243: all 20 single-page candidates passed both independent renderer exact parity. Phone-noise plain 4,410,784 B, random plain 10,005,368 B, text plain 14,651 B; smooth gray adaptive 64,135 B vs plain 255,321 B (74.88% smaller), smooth RGB Sub 80,805 vs 139,994 B (42.28% smaller). Synthetic images, one desktop run, not mobile results. New selector tries plain and one full sampled predictor candidate; does not promise the globally best filter.

## Build scope
- 6.1 adaptive lossless: raw 8-bit gray/RGB, plain vs sampled Sub/adaptive predictor, decoded exact verification, keep smaller complete image object. Original retained on no benefit.
- 6.2 native JPEG: explicit lossy modes, raw gray8 input only. Canvas may encode RGB, JPEG SOF checked for dimensions/components, dictionary matches actual output.
- 6.3 quality/DPI: High 300/.95, Balanced 250/.90, Maximum 150/.85; no upsampling. Native-source-grid PSNR and nonoverlapping 16x16 tile SSIM + detail minimum and color delta are provisional browser gates, not equivalent to independent Gaussian SSIM or renderer quality floors. Rejected JPEG falls back to smaller exact candidate or original. Independent CI assess.py evaluates lossy PDF output at 100 and 300 DPI, both renderers; externally rejected candidates remain research only.
- 6.4 exact 0/255 gray to packed 1-bit Flate; no grayscale thresholding. Desktop Group4 TIFF single-strip reference extraction, both PDF polarities evaluated, exact independent-renderer gate. Not a browser CCITT encoder.
- 6.5 desktop Pillow JPEG2000 and oracle MRC mask/background reference; known synthetic mask is not real segmentation. Not a mobile codec or WASM integration.
- Browser suite reuses strict canonical parser and single-page OPFS workers in isolated copies; 64 MiB source and 10 pages prototype max, lab 2 pages, initial 1024x1414, 2660x3760 unlock after small success on reported >=4 GiB. Raw image <=16 MiB, canvas estimated allocation <=80 MiB, native codec overhead and cumulative candidate retention not bounded by those counters. Worker 45 s timeout, 180 s job deadline; timer delays possible. No true whole-process RAM limit. Temporary output kept until explicit release. localStorage tracks scoped fixture and output names for interrupted cleanup; no cross-tab lock or guaranteed cleanup after browser storage errors. Do not run multiple lab tabs.
- Real photos, arbitrary PDFs, annotations/fonts/text/masks/ICC, encrypted or signed documents are not supported by this strict subset. No general parser or MRC segmentation, no true grayscale browser JPEG guarantee, no mobile PSS/thermal evidence for new suite.

## Testing
Lab: https://babachuran.github.io/CUPE/labs/alpha6-codec-v1/benchmarks/codec-suite/
Start small noisy fixture, all four profiles sequentially, download original, outputs and JSON, release session files; repeat on smooth, exact binary and faint-line fixtures. Full resolution only after successful small trial. No large stress tests until independent quality gates and physical memory measurement.
