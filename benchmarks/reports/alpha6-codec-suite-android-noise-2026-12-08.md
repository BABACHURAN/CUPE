# Alpha 6 unified codec suite — physical Android evidence, 2026-12-08

Two user-exported alpha6-codec-suite-v1 JSON reports, 03:57–03:58 UTC, browser reported 4 GiB, 8 logical cores. One session per fixture, fixed profile order. Seven uploaded PDF outputs independently inspected with PyMuPDF and PDFium. No raw files or device user agent published. Source fixtures reconstructed from exact Flate image streams and unchanged canonical objects; reconstructed complete-file SHA-256 matched both report source hashes. All uploaded PDFs open with two pages and unchanged MediaBox; PyMuPDF reports no repair. qpdf unavailable in local analysis, so no qpdf claim. Independent grayscale render comparison at 100 and 300 DPI, both pages and both renderers, Gaussian SSIM sigma 1.5, population covariance.

| Source bytes | Mode | Output bytes | Wall ms | Engine exact | External result |
|---:|---|---:|---:|---|---|
| 2897002 | adaptive-lossless | 1299582 | 2869.9 | true | exact |
| 2897002 | high | 1299582 | 4155.0 | true | exact |
| 2897002 | balanced | 358128 | 5047.6 | false | reject: 41.8774 dB, SSIM .94809375 below .95 |
| 2897002 | maximum | 241177 | 4805.4 | false | PDF not supplied; report only |
| 20004333 | adaptive-lossless | 8820611 | 6424.1 | true | exact |
| 20004333 | high | 8820611 | 19860.6 | true | exact |
| 20004333 | balanced | 8820611 | 19480.5 | true | exact |
| 20004333 | maximum | 8820611 | 18387.2 | true | exact |

8/8 completed runs, 16 page batches; six supplied lossless PDFs exact in all 48 page-render comparisons; one supplied lossy PDF independently rejected. Small Maximum output absent. Small Balanced embedded RGB JPEG 1024x1414 (no downsampling on small source), not genuine grayscale JPEG. Small high and lossless byte identical. Full four files identical to previous competitive CUPE lossless SHA-256 d68549c25413dc25aaa09bc499726f14d6a09aa31f03330fcb97dd4b7b56c444; all modes retained plain Flate at 2660x3760. Full source SHA-256 6d7b64ce05d8264a0afe3c7ba75b9227131057400565dd824cf385441eef30bc; small d7d614e8f788e9d830e34285261e01c42f8f700117a41d14e1d503ae2b4d09bd.

Full JPEG rejection diagnostics (worst across two pages): High PSNR 30.78895, mean tile SSIM .9414499, min detail .8363542; Balanced 29.13502, .9252942, .5941467; Maximum 25.40377, .8979058, .4742512. Existing local gate requires High 35/.98/.90, Balanced 30/.95/.80, Maximum 25/.90/.65. All rejected as intended; do not relax thresholds simply to beat vendor size. Local tile SSIM differs from external Gaussian SSIM (small Balanced local worst .952308 vs external .948094). Full lossless 6.424 s vs previous direct 3.387 s on same source, different sessions; extra attempts and worker setup plausible overhead, not isolated. Full High/Balanced/Maximum 2.86–3.09x slower than adaptive lossless with no additional savings. Peak retained replacement counter 649246 B small lossless, 4410079 B full; not total RAM or peak cumulative candidate retention. Optional page JS heap not PSS. Cleanup after user downloads not evidenced.

## Next research
Retain fail-closed lossless fallback, distinguish actual selected mode from requested preset. Align local proxy with independent renderer thresholds; separate noise from critical faint marks and test conservative region metrics. Compare full-resolution JPEG quality without mandatory downsampling, bounded alternate DPI/quality only when justified, and evaluate fast rejection from sample before costly full encodes. Native grayscale JPEG or MRC remain research, no production promotion. Same-source Adobe and Toolbox outputs remain lossy and not equivalent quality. Test smooth, binary and faint fixture on small resolution after releasing session files. Real handwriting/notes and physical PSS still pending.

Evidence SHA-256: small report 6016a6f39f8f3b9a7cb7b7485ee87896145c503718d0a5ce3ab49595fd0132a7; full report fb0ef663c1c562eb606403950c6745244a9284b5d7bb4ef2e58c57e8bdd4198a; small lossless/high 40f38d632338d9a34b78c8e29583cf784dd55b37146387c8651cc3f55bd17107; small balanced 028785ffd75b749dd5a2281894855892c436b1e297dac3d5ce38c160ce0ca070; full all modes d68549c25413dc25aaa09bc499726f14d6a09aa31f03330fcb97dd4b7b56c444.
