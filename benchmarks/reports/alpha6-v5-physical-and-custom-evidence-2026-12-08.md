# Physical V5.1 NASA output independent verification — 2026-12-08

Original 10,955,047 bytes, SHA-256 `5563218d1e47166a5709d4d3072714c75fe928db0c14c37e1ee6b65c4df3c811`.
Phone candidate 9,983,533 bytes, SHA-256 `1a7b3f4c04051a2ec4c08dce618b9ded4aea0854fb6bcd44792253cc3cd2dc79`.
Compared local original and phone output directly: 340/340 pages equal grayscale raster at 100 DPI in MuPDF, 340/340 in PDFium; zero extracted-text or page-geometry differences in MuPDF. MuPDF emitted existing ASCII85/fax decoding warnings, so this is equality of renderer outputs, not a guarantee of source validity. No Android PSS evidence. Both sources retained locally, no third-party PDFs committed.

# V5.2 first object replacement evidence

CI 48023694891 browser stage passed on public NASA, USGS, encrypted NASA press kit and the explicitly derived two-page grayscale route-coverage fixture. Derived original 1,449,395 B; QPDF reference 19,642 B; CUPE exact palette 16,085 B (18.11% smaller than reference). Both images were exact palette, BPC 1 and 2 respectively. Guarded ELTC trial changed 453,353 samples, max error 1, zero changed locked pixels, native PSNR 50.154 dB; its compressed candidate was larger than exact palette, correctly rejected. Full CI failed: PDFium scaled rendering difference 4 levels on derived page 1 at 100 DPI. No pass claimed. Added native-image sample parity in both independent renderers and separate strict scaled-render variance threshold for Indexed sample-exact candidates. Baseline QPDF and non-palette exact render equality gates unchanged. No production deployment.
