// CUPE V5.10.4 — Adaptive codec selection: cheap content analysis.
//
// One sampled pass over decoded pixels decides which codec attempts are
// worth running. Tournament evidence (V5.9 R2, §4/§6):
//   * exact-flate wins on noisy content; predictor wins on smooth (-65%)
//     but LOSES on noisy (+7-13%, 338 ms vs 189 ms) — try it only when
//     the image is actually smooth.
//   * ELTC / spatial-tone / ERL never win and cost 3-4x exact-flate.
//     On noisy gray scans 99.6% of pixels are edge-locked, so the lossy
//     attempts cannot change anything — skip them when the sampled
//     locked-pixel fraction is ~1.
//   * exact-palette never fired on noisy/smooth images — try it only
//     when the sampled unique-value count is small.
// The lossy modules themselves are NOT deleted; they stay research-only
// and run only behind the layered profile AND a passing gate.
//
// The analysis is a sampled proxy, not the exact ELTC lock map: it checks
// 4 neighbours (left/right/up/down) at |diff| >= 4 instead of ELTC's
// 8-neighbour check, on a grid capped at ~65k sampled pixels. Calibration
// against ELTC's exact lockedPixels on the V5.9 corpus is in
// benchmarks/real-pdf-v5104-5105-general/CALIBRATION.md (stage report §2).
// Pure JS, no imports, Node + browser safe.
const MAX_RAW_BYTES = 8 * 1048576, MAX_PIXELS = 4 * 1024 * 1024;

// Thresholds calibrated on the V5.9 corpus (see CALIBRATION.md). Deliberately
// conservative: a missed predictor attempt costs a few percent, a wasted
// layered attempt costs 3-7x runtime.
export const contentThresholds = Object.freeze({
  // Predictor: smooth images only, judged by adjacent-sample difference.
  // Noisy gray meanAbsDiff ~11-13, colour ~22, photo ~60, smooth ~0.04:
  // threshold 6 sits in a >100x gap. Entropy is NOT a predictor signal —
  // a smooth ramp has a near-uniform histogram (entropy 6.75 bits) yet the
  // predictor wins -65% on it, so entropy must not gate the predictor.
  predictorMaxMeanAbsDiff: 6,
  // Lossy (ELTC/spatial/ERL): skip when (almost) every pixel is edge-locked
  // (noisy scans: sampled 0.990-0.995, exact ELTC 0.996-0.999) OR when
  // adjacent diffs are large (photo: 60 — dense distinct tones the tone
  // map cannot coalesce; ELTC changed 0 samples there). Smooth passes
  // both (locked 0, diff 0.04).
  lossyMaxLockedFraction: 0.98,
  lossyMaxMeanAbsDiff: 30,
  // Palette: only when the sampled palette is small AND a substantial
  // fraction of pixels are flat (true flat-colour graphics). Sampled
  // unique count is a lower bound on the true count, so this gate is
  // permissive by design; the palette attempt itself is cheap (~111 ms).
  paletteMaxUniqueSampled: 256,
  paletteMinFlatFraction: 0.5,
  // JPEG Balanced resize: only photo-like images (few hard edges) may be
  // downsampled; text/handwriting (high locked fraction) never is.
  jpegResizeMaxLockedFraction: 0.5,
});

export function analyzeContent(raw, w, h, c, { sampleBudget = 65536 } = {}) {
  if (!(raw instanceof Uint8Array) || ![1, 3].includes(c)
    || !Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1
    || w * h > MAX_PIXELS || raw.length !== w * h * c || raw.length > MAX_RAW_BYTES)
    throw Error('content-analysis-layout');
  const total = w * h;
  const step = Math.max(1, Math.floor(Math.sqrt(total / sampleBudget)));
  const hist = new Uint32Array(256);
  const unique = new Set();
  let sampled = 0, locked = 0, flat = 0, diffSum = 0, diffCount = 0;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * c;
      sampled++;
      let isLocked = false, isFlat = true;
      for (let k = 0; k < c; k++) {
        const v = raw[i + k];
        hist[v]++;
        if (unique.size <= 512) unique.add(v);
        // Neighbour diffs (4-neighbour proxy for ELTC's 8-neighbour edge()).
        if (x > 0) { const d = Math.abs(v - raw[i - c + k]); diffSum += d; diffCount++; if (d) isFlat = false; if (d >= 4) isLocked = true; }
        if (y > 0) { const d = Math.abs(v - raw[i - w * c + k]); diffSum += d; diffCount++; if (d) isFlat = false; if (d >= 4) isLocked = true; }
        if (x + 1 < w) { const d = Math.abs(v - raw[i + c + k]); if (d >= 4) isLocked = true; }
        if (y + 1 < h) { const d = Math.abs(v - raw[i + w * c + k]); if (d >= 4) isLocked = true; }
      }
      if (isLocked) locked++;
      if (isFlat) flat++;
    }
  }
  let entropy = 0;
  const n = sampled * c;
  for (let b = 0; b < 256; b++) {
    if (!hist[b]) continue;
    const p = hist[b] / n;
    entropy -= p * Math.log2(p);
  }
  const metrics = {
    sampledPixels: sampled,
    sampledFraction: sampled / total,
    lockedFraction: sampled ? locked / sampled : 0,
    meanAbsDiff: diffCount ? diffSum / diffCount : 0,
    flatFraction: sampled ? flat / sampled : 0,
    entropyBits: entropy,
    uniqueSampled: unique.size,
    uniqueCapped: unique.size > 512,
  };
  return metrics;
}

export function decideCodecs(metrics, t = contentThresholds) {
  const tryPredictor = metrics.meanAbsDiff <= t.predictorMaxMeanAbsDiff;
  const tryLossy = metrics.lockedFraction < t.lossyMaxLockedFraction
    && metrics.meanAbsDiff <= t.lossyMaxMeanAbsDiff;
  const tryPalette = metrics.uniqueSampled <= t.paletteMaxUniqueSampled
    && metrics.flatFraction >= t.paletteMinFlatFraction;
  return {
    tryPredictor, tryLossy, tryPalette,
    reasons: {
      predictor: tryPredictor ? 'smooth-enough' : 'adjacent-diffs-too-large',
      lossy: tryLossy ? 'unlocked-tones-present' : 'locked-or-high-diff',
      palette: tryPalette ? 'small-flat-palette' : 'not-flat-or-too-many-values',
    },
  };
}

// Peak signal-to-noise ratio between two equal-length buffers (8-bit).
// Returns Infinity for identical buffers. Used to validate JPEG
// recompression: a replacement is accepted only if PSNR >= profile floor.
// Luminance (Rec.601 luma, the same coefficients the JPEG encoder uses
// for its RGB->Y conversion) of 3-component pixels. Used to score a
// grayscale recompression against its colour source: psnrDb(decodedGray,
// rgbToLuma(sourceRgb)). Throws psnr-layout on a non-RGB layout.
export function rgbToLuma(pixels) {
  if (!(pixels instanceof Uint8Array) || pixels.length % 3 || !pixels.length) throw Error('psnr-layout');
  const out = new Uint8Array(pixels.length / 3);
  for (let i = 0, j = 0; i < pixels.length; i += 3, j++) out[j] = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
  return out;
}
// Expand 1-component gray pixels to 3-component RGB (channel replication)
// so a grayscale recompression can be scored against its colour source in
// RGB space as well as in luminance space.
// V5.10.7 (bug 4): the old floor scored Extreme+gray on luminance ONLY —
// a synthetic photo passed at luma 35.2 dB while its rendered RGB PSNR was
// 14.6 dB / SSIM 0.42. Luminance hides chroma loss: the gate must require
// BOTH scores to clear the profile floor.
export function expandGrayToRgb(gray) {
  if (!(gray instanceof Uint8Array) || !gray.length) throw Error('psnr-layout');
  const out = new Uint8Array(gray.length * 3);
  for (let i = 0, j = 0; i < gray.length; i++, j += 3) out[j] = out[j + 1] = out[j + 2] = gray[i];
  return out;
}
export function grayRgbPsnrDb(backGray, srcRgb) {
  // {luma, rgb}: luma PSNR (gray vs source luminance) and RGB PSNR (gray
  // replicated to RGB vs source RGB). Both must clear the floor.
  return { luma: psnrDb(backGray, rgbToLuma(srcRgb)), rgb: psnrDb(expandGrayToRgb(backGray), srcRgb) };
}
export function psnrDb(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length || !a.length)
    throw Error('psnr-layout');
  let sse = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; sse += d * d; }
  if (!sse) return Infinity;
  return 10 * Math.log10((255 * 255 * a.length) / sse);
}
