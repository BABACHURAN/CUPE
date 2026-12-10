import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDocument,
  planCompressionRoute,
  estimateEffectiveDpi,
} from '../labs/combined/muse-v5107/src/pdf/v5/compression-planner.js';

function makeMockDoc({ images = [], hasObjStm = true, protectedFeatures = [], pageCount = 2 } = {}) {
  const objs = {};
  if (hasObjStm) {
    objs['obj:99 0 R'] = { stream: { dict: { '/Type': '/ObjStm' } } };
  }
  images.forEach((im, i) => {
    objs[`obj:${10 + i} 0 R`] = { stream: { dict: { '/Subtype': '/Image', ...im } } };
  });
  const inv = {
    pageCount,
    pages: Array.from({ length: pageCount }, () => ({ media: [0, 0, 612, 792], crop: [0, 0, 612, 792], rotate: 0, images: 1 })),
    imageCount: images.length,
    objectCount: Object.keys(objs).length,
    protectedFeatures,
  };
  return { json: { qpdf: [{ jsonversion: 2, pdfversion: '1.5' }, objs] }, inv };
}

test('estimateEffectiveDpi computes DPI from MediaBox points', () => {
  // 8.5 x 11 inch page = 612 x 792 pt; 2550 x 3300 px -> 300 DPI
  assert.equal(estimateEffectiveDpi(2550, 3300, [0, 0, 612, 792]), 300);
});

test('classifies diverse document types accurately', () => {
  // 1. Protected
  const prot = makeMockDoc({ protectedFeatures: ['/AcroForm'] });
  assert.equal(classifyDocument(prot.json, prot.inv).docClass, 'protected');

  // 2. Text / Vector
  const tv = makeMockDoc({ images: [] });
  assert.equal(classifyDocument(tv.json, tv.inv).docClass, 'text-vector');

  // 3. Uncompressed scan
  const rawScan = makeMockDoc({
    images: [{ '/Width': 1000, '/Height': 1000, '/BitsPerComponent': 8, '/ColorSpace': '/DeviceRGB', '/Filter': null, '/Length': 3000000 }],
  });
  assert.equal(classifyDocument(rawScan.json, rawScan.inv).docClass, 'uncompressed-scan');

  // 4. Monochrome scan with ASCII85+CCITT (like Apollo)
  const monoA85 = makeMockDoc({
    images: [{ '/Width': 1600, '/Height': 2200, '/BitsPerComponent': 1, '/ColorSpace': '/DeviceGray', '/Filter': ['/ASCII85Decode', '/CCITTFaxDecode'], '/Length': 20000 }],
  });
  assert.equal(classifyDocument(monoA85.json, monoA85.inv).docClass, 'uncompressed-scan');

  // 5. Already optimized mono scan (CCITT + ObjStm + no duplicates)
  const optMono = makeMockDoc({
    images: [{ '/Width': 1600, '/Height': 2200, '/BitsPerComponent': 1, '/ColorSpace': '/DeviceGray', '/Filter': '/CCITTFaxDecode', '/Length': 20000 }],
    hasObjStm: true,
  });
  assert.equal(classifyDocument(optMono.json, optMono.inv).docClass, 'already-optimized');

  // 6. Photo-heavy with high-DPI / duplicates
  const photo = makeMockDoc({
    images: [
      { '/Width': 3000, '/Height': 4000, '/BitsPerComponent': 8, '/ColorSpace': '/DeviceRGB', '/Filter': '/DCTDecode', '/Length': 400000 },
      { '/Width': 3000, '/Height': 4000, '/BitsPerComponent': 8, '/ColorSpace': '/DeviceRGB', '/Filter': '/DCTDecode', '/Length': 400000 },
    ],
  });
  const photoCls = classifyDocument(photo.json, photo.inv);
  assert.equal(photoCls.docClass, 'photo-heavy');
  assert.equal(photoCls.highDpiCount, 2);
  assert.equal(photoCls.potentialDuplicateImages, 1);

  // 7. Grayscale scan
  const gray = makeMockDoc({
    images: [{ '/Width': 800, '/Height': 1000, '/BitsPerComponent': 8, '/ColorSpace': '/DeviceGray', '/Filter': '/FlateDecode', '/Length': 100000 }],
  });
  assert.equal(classifyDocument(gray.json, gray.inv).docClass, 'grayscale-scan');
});

test('planCompressionRoute enforces lossless invariants, protected retention, and mode routing', () => {
  const prot = makeMockDoc({ protectedFeatures: ['signature'] });
  const protPlan = planCompressionRoute(classifyDocument(prot.json, prot.inv), { mode: 'maximum', jpegProfile: 'extreme', allowGrayscale: true });
  assert.equal(protPlan.route, 'retain-original');
  assert.equal(protPlan.runQpdfCompress, false);

  const tv = makeMockDoc({ images: [] });
  const tvPlan = planCompressionRoute(classifyDocument(tv.json, tv.inv), { mode: 'balanced' });
  assert.equal(tvPlan.route, 'qpdf-only');
  assert.equal(tvPlan.runImagePass, false);

  // Lossless profile must NEVER allow grayscale or downsampling even if flags are passed
  const scan = makeMockDoc({
    images: [{ '/Width': 1000, '/Height': 1000, '/BitsPerComponent': 8, '/ColorSpace': '/DeviceRGB', '/Filter': null, '/Length': 3000000 }],
  });
  const scanCls = classifyDocument(scan.json, scan.inv);
  const losslessPlan = planCompressionRoute(scanCls, {
    mode: 'maximum',
    jpegProfile: 'lossless',
    allowGrayscale: true,
    allowDownsample: true,
  });
  assert.equal(losslessPlan.allowGrayscale, false);
  assert.equal(losslessPlan.allowDownsample, false);
  assert.equal(losslessPlan.route, 'cupe-two-pass-binary');

  const balPlan = planCompressionRoute(scanCls, { mode: 'balanced', jpegProfile: 'lossless' });
  assert.equal(balPlan.route, 'cupe-single-binary');
  assert.equal(balPlan.useBinaryTransport, true);
});
