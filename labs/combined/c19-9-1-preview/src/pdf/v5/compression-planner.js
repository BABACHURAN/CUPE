// C19.7 — Intelligent Document-Aware Compression Planner.
// Classifies documents from QPDF JSON metadata (without decoding full pages)
// and selects the optimal bounded route, codec profile, and reconstruction plan.

export const PLANNER_MODES = Object.freeze(['fast', 'balanced', 'maximum', 'exhaustive']);
export const JPEG_PROFILES = Object.freeze(['lossless', 'balanced', 'extreme']);

/**
 * Estimates effective DPI of an image against page MediaBox dimensions (in PDF points, 72 pt/in).
 */
export function estimateEffectiveDpi(w, h, mediaBox) {
  if (!Array.isArray(mediaBox) || mediaBox.length !== 4) return null;
  const ptW = Math.abs(mediaBox[2] - mediaBox[0]);
  const ptH = Math.abs(mediaBox[3] - mediaBox[1]);
  if (ptW <= 0 || ptH <= 0) return null;
  const inW = ptW / 72;
  const inH = ptH / 72;
  return Math.round(Math.max(w / inW, h / inH));
}

/**
 * Classifies a PDF document from its QPDF JSON and inspectPdfJson inventory.
 */
export function classifyDocument(sourceJson, inventory, { sourceBytes = 0 } = {}) {
  const objects = sourceJson?.qpdf?.[1] ?? {};
  const pages = inventory?.pages ?? [];
  const defaultMedia = pages[0]?.media ?? null;

  let monoCount = 0;
  let grayCount = 0;
  let colorCount = 0;
  let rawImageCount = 0;
  let flateImageCount = 0;
  let dctImageCount = 0;
  let ccittImageCount = 0;
  let ascii85Count = 0;
  let highDpiCount = 0;
  let totalImageStreamBytes = 0;
  let uncompressedNonImageStreams = 0;
  const sigCounts = new Map();

  for (const obj of Object.values(objects)) {
    const d = obj?.stream?.dict;
    if (!d) continue;
    const len = typeof d['/Length'] === 'number' ? d['/Length'] : 0;
    const filter = d['/Filter'] ?? null;

    if (d['/Subtype'] !== '/Image') {
      if (filter === null) uncompressedNonImageStreams++;
      continue;
    }

    totalImageStreamBytes += len;
    const w = d['/Width'] ?? 0;
    const h = d['/Height'] ?? 0;
    const bpc = d['/BitsPerComponent'] ?? 8;
    const cs = d['/ColorSpace'] ?? '';

    if (bpc === 1) monoCount++;
    else if (cs === '/DeviceGray') grayCount++;
    else colorCount++;

    const fStr = Array.isArray(filter) ? filter.join('+') : String(filter ?? 'raw');
    if (fStr === 'raw') rawImageCount++;
    if (fStr.includes('/FlateDecode')) flateImageCount++;
    if (fStr.includes('/DCTDecode')) dctImageCount++;
    if (fStr.includes('/CCITTFaxDecode')) ccittImageCount++;
    if (fStr.includes('/ASCII85Decode')) ascii85Count++;

    const dpi = estimateEffectiveDpi(w, h, defaultMedia);
    if (dpi !== null && dpi > 250) highDpiCount++;

    const sig = `${w}x${h}:${bpc}:${cs}:${fStr}:${len}`;
    sigCounts.set(sig, (sigCounts.get(sig) ?? 0) + 1);
  }

  let potentialDuplicateImages = 0;
  for (const c of sigCounts.values()) {
    if (c > 1) potentialDuplicateImages += c - 1;
  }

  const imageCount = inventory?.imageCount ?? 0;
  const protectedFeatures = inventory?.protectedFeatures ?? [];
  const hasObjectStreams = Object.values(objects).some((o) => o?.stream?.dict?.['/Type'] === '/ObjStm');

  let docClass = 'mixed-content';
  if (protectedFeatures.length > 0) {
    docClass = 'protected';
  } else if (imageCount === 0) {
    docClass = 'text-vector';
  } else if (rawImageCount > 0 || ascii85Count > 0) {
    docClass = 'uncompressed-scan';
  } else if (monoCount / imageCount >= 0.7) {
    docClass = ccittImageCount === monoCount && hasObjectStreams && potentialDuplicateImages === 0
      ? 'already-optimized'
      : 'monochrome-scan';
  } else if (dctImageCount / imageCount >= 0.7) {
    docClass = hasObjectStreams && potentialDuplicateImages === 0 && highDpiCount === 0
      ? 'already-optimized'
      : 'photo-heavy';
  } else if (grayCount / imageCount >= 0.7) {
    docClass = 'grayscale-scan';
  }

  return {
    docClass,
    pageCount: inventory?.pageCount ?? 0,
    objectCount: inventory?.objectCount ?? 0,
    sourceBytes,
    imageCount,
    monoCount,
    grayCount,
    colorCount,
    rawImageCount,
    flateImageCount,
    dctImageCount,
    ccittImageCount,
    ascii85Count,
    highDpiCount,
    potentialDuplicateImages,
    totalImageStreamBytes,
    uncompressedNonImageStreams,
    hasObjectStreams,
    protectedFeatures,
  };
}

/**
 * Selects the compression route, codec profile, and cost/savings estimate
 * based on document classification and user-selected mode/profile.
 */
export function planCompressionRoute(
  classification,
  {
    mode = 'balanced',
    jpegProfile = 'lossless',
    allowGrayscale = false,
    allowDownsample = false,
  } = {}
) {
  if (!PLANNER_MODES.includes(mode)) throw Error('unknown-planner-mode:' + mode);
  if (!JPEG_PROFILES.includes(jpegProfile)) throw Error('unknown-jpeg-profile:' + jpegProfile);

  const lossless = jpegProfile === 'lossless';
  const effectiveGrayscale = !lossless && jpegProfile === 'extreme' && allowGrayscale;
  const effectiveDownsample = !lossless && allowDownsample;

  if (classification.docClass === 'protected') {
    return {
      route: 'retain-original',
      runQpdfCompress: false,
      runImagePass: false,
      runSecondPass: false,
      useBinaryTransport: false,
      codecProfile: 'exact',
      jpegProfile: 'lossless',
      allowGrayscale: false,
      allowDownsample: false,
      estimatedSavingsRatio: 0,
      routeReason: 'protected-features-present',
    };
  }

  if (mode === 'exhaustive') {
    return {
      route: 'exhaustive',
      runQpdfCompress: true,
      runImagePass: classification.imageCount > 0,
      runSecondPass: classification.imageCount > 0,
      useBinaryTransport: true,
      codecProfile: lossless ? 'guarded' : 'guarded',
      jpegProfile,
      allowGrayscale: effectiveGrayscale,
      allowDownsample: effectiveDownsample,
      estimatedSavingsRatio: 0.15,
      routeReason: 'research-exhaustive-tournament',
    };
  }

  // Text & vector PDFs have no embedded images to extract
  if (classification.docClass === 'text-vector') {
    return {
      route: 'qpdf-only',
      runQpdfCompress: true,
      runImagePass: false,
      runSecondPass: false,
      useBinaryTransport: false,
      codecProfile: 'exact',
      jpegProfile: 'lossless',
      allowGrayscale: false,
      allowDownsample: false,
      estimatedSavingsRatio: classification.uncompressedNonImageStreams > 0 || !classification.hasObjectStreams ? 0.25 : 0.03,
      routeReason: 'text-vector-no-images',
    };
  }

  // Already-optimized PDFs in lossless mode: don't waste CPU extracting/re-encoding images
  if (classification.docClass === 'already-optimized' && lossless) {
    return {
      route: 'qpdf-only',
      runQpdfCompress: true,
      runImagePass: false,
      runSecondPass: false,
      useBinaryTransport: false,
      codecProfile: 'exact',
      jpegProfile: 'lossless',
      allowGrayscale: false,
      allowDownsample: false,
      estimatedSavingsRatio: 0.01,
      routeReason: 'already-optimized-lossless-skip-image-pass',
    };
  }

  // Photo-heavy PDFs in strict lossless mode without duplicates: JPEG streams are already DCT-compressed
  if (
    classification.docClass === 'photo-heavy' &&
    lossless &&
    classification.potentialDuplicateImages === 0 &&
    classification.flateImageCount === 0 &&
    classification.rawImageCount === 0 &&
    mode === 'fast'
  ) {
    return {
      route: 'qpdf-only',
      runQpdfCompress: true,
      runImagePass: false,
      runSecondPass: false,
      useBinaryTransport: false,
      codecProfile: 'exact',
      jpegProfile: 'lossless',
      allowGrayscale: false,
      allowDownsample: false,
      estimatedSavingsRatio: 0.02,
      routeReason: 'photo-heavy-lossless-fast-qpdf-only',
    };
  }

  let estimatedSavingsRatio = 0.08;
  if (classification.docClass === 'uncompressed-scan') estimatedSavingsRatio = 0.45;
  else if (classification.potentialDuplicateImages > 0) estimatedSavingsRatio = 0.20;
  else if (!lossless && classification.dctImageCount > 0) estimatedSavingsRatio = 0.30;
  else if (classification.docClass === 'monochrome-scan') estimatedSavingsRatio = 0.12;

  const runSecondPass = mode === 'maximum' && (estimatedSavingsRatio >= 0.10 || !lossless);

  return {
    route: runSecondPass ? 'cupe-two-pass-binary' : 'cupe-single-binary',
    runQpdfCompress: true,
    runImagePass: true,
    runSecondPass,
    useBinaryTransport: true,
    codecProfile: 'guarded',
    jpegProfile,
    allowGrayscale: effectiveGrayscale,
    allowDownsample: effectiveDownsample,
    estimatedSavingsRatio,
    routeReason: `${mode}-${classification.docClass}-${jpegProfile}`,
  };
}
