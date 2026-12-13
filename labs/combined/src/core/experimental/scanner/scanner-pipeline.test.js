// R15 (scanner-pipeline.js) vs R16 (scanner-low-memory.js) parity tests.
// R16 claims the same interpolation and filter arithmetic as R15 with fewer
// simultaneous intermediates. These tests convert that claim from a reading
// conclusion into a measured fact on deterministic synthetic fixtures.
// No production code is changed by this file.
import test from 'node:test';
import assert from 'node:assert/strict';
import {processDocument, suggestCorners} from './scanner-pipeline.js';
import {processDocumentLowMemory} from './scanner-low-memory.js';

const MODES = ['original', 'magic-color', 'grayscale', 'fine-text', 'p32'];

function fixture(w, h, kind) {
  const data = new Uint8Array(w * h * 4);
  let seed = 42;
  const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (kind === 'uniform') { data[i] = 200; data[i + 1] = 200; data[i + 2] = 200; }
    else if (kind === 'noise') { data[i] = rand() * 255; data[i + 1] = rand() * 255; data[i + 2] = rand() * 255; }
    else { // gradient page with dark text-like bars
      const bar = (y % 16) < 3 && x > w * 0.15 && x < w * 0.85;
      const v = bar ? 30 : 180 + Math.round(60 * x / w);
      data[i] = v; data[i + 1] = Math.max(0, v - 20); data[i + 2] = Math.max(0, v - 40);
    }
    data[i + 3] = 255;
  }
  return data;
}

const FIXTURES = [
  {name: 'gradient 320x240', w: 320, h: 240, kind: 'gradient',
   corners: [[10, 8], [310, 14], [304, 232], [16, 226]]},
  {name: 'noise odd 1003x129', w: 1003, h: 129, kind: 'noise',
   corners: [[0, 0], [1002, 0], [1002, 128], [0, 128]]},
  {name: 'uniform 64x64', w: 64, h: 64, kind: 'uniform',
   corners: [[2, 2], [61, 2], [61, 61], [2, 61]]},
  {name: 'small 8x6 rotated quad', w: 64, h: 48, kind: 'gradient',
   corners: [[20, 4], [58, 16], [44, 44], [6, 32]]},
];

for (const f of FIXTURES) {
  for (const mode of MODES) {
    test(`R15/R16 byte parity: ${f.name}, mode=${mode}`, async () => {
      const data = fixture(f.w, f.h, f.kind);
      const r15 = await processDocument(data, f.w, f.h, f.corners, mode, {confirmed: true});
      const r16 = await processDocumentLowMemory(data, f.w, f.h, f.corners, mode, {confirmed: true});
      assert.equal(r16.width, r15.width);
      assert.equal(r16.height, r15.height);
      assert.equal(r16.channels, r15.channels);
      if (mode === 'p32') {
        assert.ok(r15.png instanceof Uint8Array && r15.png.length > 8);
        assert.deepEqual([...r16.png], [...r15.png]);
      } else {
        assert.deepEqual([...r16.pixels], [...r15.pixels]);
      }
      // R16 exists to hold fewer intermediates; its estimate must not exceed R15's.
      assert.ok(r16.estimatedBytes <= r15.estimatedBytes,
        `R16 estimate ${r16.estimatedBytes} > R15 ${r15.estimatedBytes}`);
    });
  }
}

test('unconfirmed corners are rejected by both pipelines', async () => {
  const data = fixture(32, 32, 'gradient');
  const corners = [[0, 0], [31, 0], [31, 31], [0, 31]];
  await assert.rejects(processDocument(data, 32, 32, corners, 'original', {}), /Confirm corners/);
  await assert.rejects(processDocumentLowMemory(data, 32, 32, corners, 'original', {}), /Confirm corners/);
});

test('unknown mode is rejected by both pipelines', async () => {
  const data = fixture(32, 32, 'gradient');
  const corners = [[0, 0], [31, 0], [31, 31], [0, 31]];
  await assert.rejects(processDocument(data, 32, 32, corners, 'sepia', {confirmed: true}), RangeError);
  await assert.rejects(processDocumentLowMemory(data, 32, 32, corners, 'sepia', {confirmed: true}), RangeError);
});

test('invalid raster is rejected by both pipelines', async () => {
  const corners = [[0, 0], [31, 0], [31, 31], [0, 31]];
  await assert.rejects(processDocument(new Uint8Array(10), 32, 32, corners, 'original', {confirmed: true}), RangeError);
  await assert.rejects(processDocumentLowMemory(new Uint8Array(10), 32, 32, corners, 'original', {confirmed: true}), RangeError);
});

test('budget-exceeded is rejected by both pipelines', async () => {
  const data = fixture(320, 240, 'gradient');
  const corners = [[0, 0], [319, 0], [319, 239], [0, 239]];
  await assert.rejects(processDocument(data, 320, 240, corners, 'original', {confirmed: true, budgetBytes: 1024}), RangeError);
  await assert.rejects(processDocumentLowMemory(data, 320, 240, corners, 'original', {confirmed: true, budgetBytes: 1024}), RangeError);
});

test('suggestCorners asks for manual corners on a uniform image', async () => {
  const data = fixture(128, 128, 'uniform');
  const result = await suggestCorners(data, 128, 128);
  assert.notEqual(result.status, 'candidate');
});
