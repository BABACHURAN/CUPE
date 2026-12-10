import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import {
  buildBinaryPatch,
  extractBinaryStreams,
  applyBinaryPatch,
} from '../labs/combined/muse-v5107/src/pdf/v5/binary-transport.js';
import { makePatch } from '../labs/combined/muse-v5107/src/pdf/v5/embedded.js';

const require = createRequire(import.meta.url);
const cacheDir = path.join(process.env.TMPDIR || '/tmp', 'cupe-qpdf-cache');
const hasPinnedQpdf = fs.existsSync(path.join(cacheDir, 'qpdf.js')) && fs.existsSync(path.join(cacheDir, 'qpdf.wasm'));

function makeTwoImagePdf(stream1, stream2) {
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << /XObject << /Im0 4 0 R /Im1 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
  ];
  const makeImgObj = (num, bytes) => [
    Buffer.from(`${num} 0 obj\n<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${bytes.length} >>\nstream\n`),
    bytes,
    Buffer.from('\nendstream\nendobj\n'),
  ];
  const content = Buffer.from('q 50 0 0 50 0 0 cm /Im0 Do Q q 50 0 0 50 50 0 cm /Im1 Do Q');
  const obj6 = Buffer.from(`6 0 obj\n<< /Length ${content.length} >>\nstream\n${content.toString('binary')}\nendstream\nendobj\n`, 'binary');

  const chunks = [Buffer.from('%PDF-1.4\n')];
  const offsets = [0];
  let pos = chunks[0].length;
  for (const s of objs) {
    offsets.push(pos);
    const b = Buffer.from(s);
    chunks.push(b);
    pos += b.length;
  }
  for (const [num, s] of [[4, stream1], [5, stream2]]) {
    offsets.push(pos);
    for (const part of makeImgObj(num, s)) {
      chunks.push(part);
      pos += part.length;
    }
  }
  offsets.push(pos);
  chunks.push(obj6);
  pos += obj6.length;

  let xref = `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  chunks.push(Buffer.from(xref + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`));
  return Buffer.concat(chunks);
}

test('buildBinaryPatch eliminates Base64 ~33% JSON expansion', () => {
  const payload = crypto.randomBytes(64 * 1024);
  const dict = { '/Type': '/XObject', '/Subtype': '/Image', '/Width': 64, '/Height': 64, '/ColorSpace': '/DeviceRGB', '/BitsPerComponent': 8, '/Filter': '/FlateDecode' };
  const binPatch = buildBinaryPatch({
    header: { pdfversion: '1.4' },
    entries: { 'obj:4 0 R': { dict, bytes: payload } },
  });
  const b64Patch = JSON.stringify(makePatch({ jsonversion: 2, pdfversion: '1.4' }, {
    'obj:4 0 R': { stream: { dict, data: payload.toString('base64') } },
  }));
  assert.ok(binPatch.jsonBytes < 512, `compact JSON should be tiny, got ${binPatch.jsonBytes}`);
  assert.ok(binPatch.jsonBytes + binPatch.totalDataBytes < b64Patch.length * 0.8);
});

test('QPDF JSON v2 binary extraction and datafile patching preserve exact bytes and pass --check', { skip: !hasPinnedQpdf }, async () => {
  const jsCode = fs.readFileSync(path.join(cacheDir, 'qpdf.js'), 'utf8');
  const createModule = new Function('require', '__dirname', jsCode + '; return Module;')(require, cacheDir);
  const locateFile = (p) => path.join(cacheDir, p);

  // Include arbitrary binary bytes (0x00, 0xFF, \r, \n) inside compressed streams
  const orig1 = zlib.deflateSync(crypto.randomBytes(8 * 8 * 3), { level: 1 });
  const orig2 = zlib.deflateSync(crypto.randomBytes(8 * 8 * 3), { level: 1 });
  const new1 = zlib.deflateSync(Buffer.alloc(8 * 8 * 3, 0x11), { level: 9 });
  const new2 = zlib.deflateSync(Buffer.alloc(8 * 8 * 3, 0x22), { level: 9 });
  const pdf = makeTwoImagePdf(orig1, orig2);

  const q = await createModule({ locateFile, print: () => {}, printErr: () => {} });
  q.FS.mkdir('/source');
  q.FS.writeFile('/source/in.pdf', pdf);

  // 1. Binary extraction
  const ex = extractBinaryStreams(q, { inputPath: '/source/in.pdf', objectIds: ['obj:4 0 R', 'obj:5 0 R'] });
  assert.ok(ex.header?.pdfversion);
  assert.equal(Buffer.from(ex.streams['obj:4 0 R'].bytes).equals(orig1), true);
  assert.equal(Buffer.from(ex.streams['obj:5 0 R'].bytes).equals(orig2), true);

  // 2. Binary datafile patch
  const patch = buildBinaryPatch({
    header: ex.header,
    entries: {
      'obj:4 0 R': { dict: ex.streams['obj:4 0 R'].dict, bytes: new1 },
      'obj:5 0 R': { dict: ex.streams['obj:5 0 R'].dict, bytes: new2 },
    },
  });
  const outPdf = applyBinaryPatch(q, {
    inputPath: '/source/in.pdf',
    outputPath: '/out.pdf',
    patchJson: patch.patchJson,
    datafiles: patch.datafiles,
  });
  assert.ok(outPdf.length > 100);

  // 3. Verify output PDF passes qpdf --check and preserves exact bytes
  q.FS.writeFile('/verify.pdf', outPdf);
  assert.equal(q.callMain(['--check', '/verify.pdf']), 0);

  q.FS.mkdir('/ver');
  q.callMain(['--json-output=2', '--json-stream-data=file', '--json-stream-prefix=/ver/s', '--decode-level=none', '/verify.pdf', '/ver.json']);
  const vJson = JSON.parse(new TextDecoder().decode(q.FS.readFile('/ver.json')));
  const extractedNewStreams = Object.values(vJson.qpdf[1])
    .filter((v) => v?.stream?.dict?.['/Subtype'] === '/Image')
    .map((v) => Buffer.from(q.FS.readFile(v.stream.datafile)));

  assert.equal(extractedNewStreams.length, 2);
  assert.ok(extractedNewStreams.some((b) => b.equals(new1)));
  assert.ok(extractedNewStreams.some((b) => b.equals(new2)));
});
