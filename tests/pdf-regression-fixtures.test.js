import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { inspectPdfJson } from '../labs/combined/muse-v5107/src/pdf/v5/inspect.js';
import { classifyDocument, planCompressionRoute } from '../labs/combined/muse-v5107/src/pdf/v5/compression-planner.js';
import { inventoryAllEligibleImages } from '../labs/combined/muse-v5107/src/pdf/v5/byte-budget-planner.js';
import { extractBinaryStreams, buildBinaryPatch, applyBinaryPatch } from '../labs/combined/muse-v5107/src/pdf/v5/binary-transport.js';
import { hashBlob } from '../labs/combined/muse-v5107/src/pdf/v5/blob-sha256.js';

const require = createRequire(import.meta.url);
const cacheDir = path.join(process.env.TMPDIR || '/tmp', 'cupe-qpdf-cache');
const hasPinnedQpdf = fs.existsSync(path.join(cacheDir, 'qpdf.js')) && fs.existsSync(path.join(cacheDir, 'qpdf.wasm'));

function buildPdfFromObjects(objStringsOrBuffers, extraCatalog = '') {
  const chunks = [Buffer.from('%PDF-1.4\n')];
  const offsets = [0];
  let pos = chunks[0].length;
  for (const item of objStringsOrBuffers) {
    offsets.push(pos);
    const b = Buffer.isBuffer(item) ? item : Buffer.from(item, 'binary');
    chunks.push(b);
    pos += b.length;
  }
  let xref = `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  const trailer = `trailer\n<< /Size ${offsets.length} /Root 1 0 R ${extraCatalog}>>\nstartxref\n${pos}\n%%EOF\n`;
  chunks.push(Buffer.from(xref + trailer, 'binary'));
  return Buffer.concat(chunks);
}

function makeTextVectorPdf() {
  const content = Buffer.from('BT /F1 12 Tf 72 720 Td (Hello CUPE C19) Tj ET');
  return buildPdfFromObjects([
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${content.length} >>\nstream\n${content.toString('binary')}\nendstream\nendobj\n`,
  ]);
}

function makeDuplicateImagePdf() {
  const raw = Buffer.alloc(16 * 16 * 3, 0x42);
  const flate = zlib.deflateSync(raw, { level: 1 });
  const imgObj = (id) => Buffer.concat([
    Buffer.from(`${id} 0 obj\n<< /Type /XObject /Subtype /Image /Width 16 /Height 16 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${flate.length} >>\nstream\n`),
    flate,
    Buffer.from('\nendstream\nendobj\n'),
  ]);
  const c = Buffer.from('q 50 0 0 50 0 0 cm /Im0 Do Q q 50 0 0 50 60 0 cm /Im1 Do Q');
  return buildPdfFromObjects([
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 4 0 R /Im1 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    imgObj(4),
    imgObj(5),
    `6 0 obj\n<< /Length ${c.length} >>\nstream\n${c.toString('binary')}\nendstream\nendobj\n`,
  ]);
}

function makeIndirectLengthPdf() {
  const raw = zlib.deflateSync(Buffer.alloc(8 * 8 * 3, 0x77), { level: 1 });
  const img = Buffer.concat([
    Buffer.from('4 0 obj\n<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length 6 0 R >>\nstream\n'),
    raw,
    Buffer.from('\nendstream\nendobj\n'),
  ]);
  const c = Buffer.from('q 50 0 0 50 0 0 cm /Im0 Do Q');
  return buildPdfFromObjects([
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    img,
    `5 0 obj\n<< /Length ${c.length} >>\nstream\n${c.toString('binary')}\nendstream\nendobj\n`,
    `6 0 obj\n${raw.length}\nendobj\n`,
  ]);
}

function makeProtectedPdf(kind) {
  const extra =
    kind === 'signed'
      ? '/AcroForm << /Fields [4 0 R] /SigFlags 3 >>'
      : kind === 'tagged'
      ? '/StructTreeRoot << /Type /StructTreeRoot >>'
      : '';
  const pageExtra = kind === 'annots' ? '/Annots [4 0 R]' : '';
  const obj4 =
    kind === 'signed'
      ? '4 0 obj\n<< /Type /Annot /Subtype /Widget /FT /Sig /V << /Type /Sig /ByteRange [0 10 20 30] >> >>\nendobj\n'
      : '4 0 obj\n<< /Type /Annot /Subtype /Link /Rect [0 0 10 10] >>\nendobj\n';
  return buildPdfFromObjects([
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${extra} >>\nendobj\n`,
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ${pageExtra} >>\nendobj\n`,
    obj4,
  ]);
}

test('regression fixtures: text-vector, duplicate-images, indirect-length, protected (signed/tagged/annots), corrupt, and bomb-like', { skip: !hasPinnedQpdf }, async () => {
  const jsCode = fs.readFileSync(path.join(cacheDir, 'qpdf.js'), 'utf8');
  const createModule = new Function('require', '__dirname', jsCode + '; return Module;')(require, cacheDir);
  const locateFile = (p) => path.join(cacheDir, p);

  async function inspectWithQpdf(pdfBytes) {
    const q = await createModule({ locateFile, print: () => {}, printErr: () => {} });
    q.FS.writeFile('/in.pdf', pdfBytes);
    const checkCode = q.callMain(['--check', '/in.pdf']);
    const jsonCode = q.callMain(['--json', '--json-stream-data=none', '/in.pdf', '/info.json']);
    const json = jsonCode === 0 ? JSON.parse(new TextDecoder().decode(q.FS.readFile('/info.json'))) : null;
    return { q, checkCode, json };
  }

  // 1. Text & Vector PDF -> qpdf-only route
  const tv = await inspectWithQpdf(makeTextVectorPdf());
  assert.equal(tv.checkCode, 0);
  const tvInv = inspectPdfJson(tv.json);
  const tvCls = classifyDocument(tv.json, tvInv);
  assert.equal(tvCls.docClass, 'text-vector');
  assert.equal(planCompressionRoute(tvCls, { mode: 'balanced' }).route, 'qpdf-only');

  // 2. Duplicate images -> binary extract + single binary datafile patch + check passes
  const dup = await inspectWithQpdf(makeDuplicateImagePdf());
  assert.equal(dup.checkCode, 0);
  const dupInv = inspectPdfJson(dup.json);
  const dupAll = inventoryAllEligibleImages(dup.json);
  assert.equal(dupAll.totalAdmitted, 2);
  const ex = extractBinaryStreams(dup.q, { inputPath: '/in.pdf', objectIds: ['obj:4 0 R', 'obj:5 0 R'] });
  const h4 = await hashBlob(new Blob([ex.streams['obj:4 0 R'].bytes]));
  const h5 = await hashBlob(new Blob([ex.streams['obj:5 0 R'].bytes]));
  assert.equal(h4, h5);
  const recompressed = zlib.deflateSync(Buffer.alloc(16 * 16 * 3, 0x42), { level: 9 });
  const patch = buildBinaryPatch({
    header: ex.header,
    entries: { 'obj:4 0 R': { dict: ex.streams['obj:4 0 R'].dict, bytes: recompressed } },
  });
  const outDup = applyBinaryPatch(dup.q, { inputPath: '/in.pdf', patchJson: patch.patchJson, datafiles: patch.datafiles });
  dup.q.FS.writeFile('/out_dup.pdf', outDup);
  assert.equal(dup.q.callMain(['--check', '/out_dup.pdf']), 0);

  // 3. Indirect stream length -> QPDF resolves and binary extraction succeeds
  const ind = await inspectWithQpdf(makeIndirectLengthPdf());
  assert.equal(ind.checkCode, 0);
  const indAll = inventoryAllEligibleImages(ind.json);
  assert.equal(indAll.totalAdmitted, 1);

  // 4. Protected PDFs (signed, tagged, annotations) -> retained safely
  for (const kind of ['signed', 'tagged', 'annots']) {
    const prot = await inspectWithQpdf(makeProtectedPdf(kind));
    assert.equal(prot.checkCode, 0);
    const inv = inspectPdfJson(prot.json);
    assert.ok(inv.protectedFeatures.length > 0, `${kind} must report protectedFeatures`);
    const cls = classifyDocument(prot.json, inv);
    assert.equal(cls.docClass, 'protected');
    assert.equal(planCompressionRoute(cls, { mode: 'maximum', jpegProfile: 'extreme' }).route, 'retain-original');
  }

  // 5. Corrupt / truncated PDF -> non-zero exit from QPDF
  const qBad = await createModule({ locateFile, print: () => {}, printErr: () => {} });
  qBad.FS.writeFile('/corrupt.pdf', Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog'));
  let badExit = 0;
  try { badExit = qBad.callMain(['--check', '/corrupt.pdf']); } catch (e) { badExit = e?.status ?? 1; } finally { process.exitCode = 0; }
  assert.notEqual(badExit, 0);

  // 6. Decompression-bomb-like metadata (20000x20000 RGB = 1.2 GB decoded) -> rejected by inventory budget!
  const bombJson = {
    qpdf: [
      { jsonversion: 2, pdfversion: '1.4' },
      {
        'obj:1 0 R': { value: { '/Type': '/Catalog', '/Pages': '2 0 R' } },
        'obj:2 0 R': { value: { '/Type': '/Pages', '/Kids': ['3 0 R'], '/Count': 1 } },
        'obj:3 0 R': { value: { '/Type': '/Page', '/Parent': '2 0 R', '/MediaBox': [0, 0, 612, 792], '/Resources': { '/XObject': { '/Bomb': '4 0 R' } } } },
        'obj:4 0 R': { stream: { dict: { '/Type': '/XObject', '/Subtype': '/Image', '/Width': 20000, '/Height': 20000, '/BitsPerComponent': 8, '/ColorSpace': '/DeviceRGB', '/Filter': '/FlateDecode' } } },
      },
    ],
  };
  const bombInv = inventoryAllEligibleImages(bombJson);
  assert.equal(bombInv.totalAdmitted, 0);
  assert.ok(bombInv.dictionarySkippedCounts['layout-budget-or-colorspace'] === 1);
});
