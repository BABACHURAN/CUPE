import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPdfBlob} from '../labs/combined/src/core/experimental/scanner/pdf-writer.js';

test('pdf writer: xref offsets point at objects, page bytes embedded verbatim', async () => {
  const jpg = new Uint8Array([0xff,0xd8,0xff,0xe0,1,2,3,4,0xff,0xd9]);
  const pages = [0,1,2].map(() => ({blob: new Blob([jpg], {type:'image/jpeg'}), width: 100, height: 140}));
  const pdf = buildPdfBlob(pages);
  const bytes = new Uint8Array(await pdf.arrayBuffer());
  const text = new TextDecoder('latin1').decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.match(text, /\/Count 3/);
  // every xref offset must land exactly on "<id> 0 obj"
  const xrefAt = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(xrefAt, xrefAt + 4), 'xref');
  const lines = text.slice(xrefAt).split('\n');
  const total = Number(lines[1].split(' ')[1]);
  assert.equal(total, 12);
  for (let id = 1; id < total; id++) {
    const off = Number(lines[2 + id].slice(0, 10));
    assert.equal(text.slice(off, off + String(id).length + 6), id + ' 0 obj', 'object ' + id);
  }
  // page JPEG bytes appear verbatim three times
  let count = 0;
  for (let i = 0; i + jpg.length <= bytes.length; i++) {
    if (jpg.every((b, j) => bytes[i + j] === b)) count++;
  }
  assert.equal(count, 3);
});
