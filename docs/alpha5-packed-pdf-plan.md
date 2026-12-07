# Alpha 5 — packed binary PDF research

Baseline: frozen v0.2.0-alpha.4 and [PDF compatibility report](../benchmarks/reports/build51-pdf-compat-results-2026-12-07.md). The current PDF library emits 8-bit DeviceRGB even for 1-bit PNG. At 3072×4080 this is 37,601,280 decoded bytes versus 1,566,720 packed bytes (excluding row filter bytes); neither is a physical RAM measurement.

## Build 1
Reuse the scanner's zlib-compressed PNG IDAT payload without RGB expansion. Accept only internally produced grayscale, non-interlaced, 1-bit PNG with filter-0 scanlines. Use PDF Image XObject /DeviceGray /BitsPerComponent 1 /FlateDecode and /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 1 /Columns width >>. Preserve black=0 white=1 and MSB-first row packing. Write PDF offsets in bytes, stream lengths, page geometry and xref accurately. Keep output as Blob parts; do not concatenate full decoded images. Reject unsupported inputs; existing PDF library remains fallback outside this prototype.

## Gates
- Independent parser and renderer: pixel parity, odd widths, polarity, DPI/page geometry, xref and stream lengths.
- Malformed input, cancellation, page count and resource bounds.
- Repeat baseline and candidate on same fixtures with pinned library and browser; separate PNG generation from PDF embedding time; report median/IQR, output bytes and decoded sizes.
- Multi-page order, dimensions and mixed DPI; Android memory sampling with matched idle baselines and repeated counterbalanced runs.
- No production integration, release or claims of measured RAM savings until evidence is available.
