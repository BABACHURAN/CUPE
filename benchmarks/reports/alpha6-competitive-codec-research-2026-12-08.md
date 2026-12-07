# Alpha 6 competitive codec research — 2026-12-08 (IST)

## Evidence and scope
Same two-page synthetic grayscale line/noise PDF as the phone competitive report. All three supplied PDF file SHA-256 hashes matched the report. Reconstructed raw canonical PDF from CUPE's two decoded Flate streams; exact original SHA-256 matched 6d7b64ce05d8264a0afe3c7ba75b9227131057400565dd824cf385441eef30bc (20,004,333 bytes). Original 2660x3760 gray8 pixels/page. Toolbox DCTDecode RGB 1240x1754 150 DPI; Adobe High JPXDecode gray8 1189x1681 144 DPI; CUPE FlateDecode gray8 2660x3760 ~322 DPI. Adobe elapsed time and device memory not measured. External source usage attested by tester; matching output hashes prove the imported outputs are the same as reported, not the internals of vendor encoders.

Desktop-only experiment: Pillow 12.3.0, reported JPEG library version 6.2, OpenJPEG 2.5.4, NumPy/scikit-image; independent MuPDF and PDFium at 300 DPI grayscale, both pages, worst PSNR/SSIM. No mobile performance measurements. Reproducible harness in benchmarks/competitive-compression/compare.py (adapted from local executed scripts; checked-in harness itself not yet run in CI). No user-supplied PDFs distributed.

| Candidate | PDF bytes | Worst PSNR dB | Worst SSIM | Local encode + assembly ms |
|---|---:|---:|---:|---:|
| Toolbox | 202245 | 26.5876 | .923090 | not measured |
| Adobe High | 707468 | 27.8246 | .933997 | not measured |
| CUPE lossless | 8820611 | exact | 1 | not measured |
| Gray JPEG 150 dpi q75 | 205965 | 28.0938 | .929140 | 153 |
| Gray JPEG 150 dpi q90 | 405048 | 28.1472 | .932958 | 145 |
| Gray JPEG 200 dpi q85 | 496415 | 30.3451 | .943088 | 151 |
| Gray JPEG 250 dpi q90 | 1253073 | 32.0318 | .954743 | 204 |
| Gray JPEG 300 dpi q85 | 1335303 | 36.4577 | .958750 | 230 |
| Gray JPEG 300 dpi q95 | 3582942 | 36.7107 | .968784 | 286 |
| Gray JP2 150 dpi rate8 | 544697 | 28.1660 | .935249 | 677 |
| Gray JP2 250 dpi rate8 | 1511284 | 32.0681 | .957007 | 1656 |

Lanczos resize, native Pillow grayscale JPEG optimized entropy coding; JPEG2000 irreversible, single rate target 8. Timings exclude reference extraction, render/verification and browser overhead; not repeated trials. The 200 DPI JPEG candidate is 29.83% smaller than Adobe with higher observed scores on this fixture, but fails existing Balanced SSIM .95 gate. The 250 DPI JPEG q90 candidate meets aggregate Balanced floors (30 dB/.95), not full region checks. Neither tested 300 DPI JPEG meets High SSIM .98. No release candidate selected. JPEG2000 shows slightly better scores than the corresponding 150 DPI JPEG q90 but higher size/cost. Do not add a WASM runtime solely on this example. Need real notes/photos, vectors and mixed PDFs.

## PNG predictors: actual same-source payload test
Native Python zlib level 6, two original grayscale image streams, decoded exact equality for each mode. Does not measure browser implementation or PDF overhead.

| Method | Total compressed image payload bytes |
|---|---:|
| Plain | 8844317 |
| Sub | 9987346 |
| Up | 10891864 |
| Adaptive None/Sub/Up minimum absolute residual | 10576608 |

All predictors are larger on this noisy input; keep plain Flate. Actual browser CUPE payload is 8,819,441 bytes; different encoder settings mean native plain baseline is not identical. Existing JS predictor workflow results not yet verified. Add Average/Paeth only if diverse smooth-image tests justify cost; bounded sampling and actual candidate size decide, never select by heuristic alone.

## Implementation order
1. Finish JS predictor unit/independent PDF parity tests. Select candidate only if complete object smaller, byte-exact verified, no increase in peak retained budget; only strict raw 8-bit Gray/RGB images, keep unsupported protected inputs unchanged.
2. Build one-image browser-native JPEG probe (OffscreenCanvas, capped RGBA allocation, one worker). Canvas JPEG quality is a browser hint; parse SOF dimensions/component count, do not label RGB JPEG DeviceGray. Native browser encoders may emit three components for gray pixels. Benchmark before evaluating libjpeg-turbo WASM with genuine grayscale encoding. No new library yet.
3. Selectively replace only eligible image XObjects, preserve page tree, resource references, text, annotations, forms, masks, rotation, ICC/profile and semantics. For unsupported color/mask/filter/encryption/signature, fail closed. Retain original if output larger, structural or quality gate fails. No full-page rasterization for general PDFs. Bound attempts and intermediate bytes; single worker batch, OPFS output; independently test cancellation and stale cleanup. Preserve existing low-memory production admission.
4. Compare per-image candidates with source-quality floor and region guards (fine lines, equations, faint marks), verify full output structure and text. Keep resolution/quality profiles separate; no silent lossy changes in lossless mode. Benchmark at 100/300 DPI and native pixels, renderers MuPDF/PDFium. Measure Android PSS externally, temperature and storage; current page heap is not total RAM.
5. Reuse packed writer for existing trusted binary scans (Alpha 5), research CCITT G4 and mixed raster content later. Binarization is explicitly lossy relative to grayscale; no lossy symbol substitution. Optional OpenJPEG BSD-2 WASM only if bundle, memory, latency, security, compatibility and fidelity benefits measured. No remote service required for CUPE.

## References
- Adobe optimizer: https://helpx.adobe.com/acrobat/desktop/create-documents/optimize-pdfs/pdf-optimizer-settings.html
- W3C PNG filters: https://www.w3.org/TR/png/
- qpdf selective image optimization: https://qpdf.readthedocs.io/en/stable/cli.html
- Browser native JPEG: https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas/convertToBlob
- libjpeg-turbo grayscale options: https://github.com/libjpeg-turbo/libjpeg-turbo/blob/main/doc/usage.txt
- OpenJPEG license and codec: https://www.openjpeg.org/
- Internet Archive MRC: https://archive-pdf-tools.readthedocs.io/en/latest/mrc.html

No production Toolbox, release, existing ABP or lab changes in this experiment.
