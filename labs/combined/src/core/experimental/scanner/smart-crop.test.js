// Smart-crop regression tests: notebook spread, shading, diagnostics.
// Fixtures are deterministic synthetic RGBA. The left-darker cases reproduce
// the diagnosed failure where spine shading pulled the seam inward or made
// auto mode return only the right page (see SMART-CROP-REPORT.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import {detectLines} from './smart-crop.js';

function spread(w = 800, h = 600, {leftBright = 210, rightBright = 215, gutter = 90, bg = 60} = {}) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = bg;
    const inY = y > 60 && y < 540;
    if (inY && x > 60 && x < 395) v = leftBright - Math.max(0, x - 340) * 1.2;
    if (inY && x >= 405 && x < 740) v = rightBright - Math.max(0, 460 - x) * 1.2;
    if (inY && x >= 395 && x < 405) v = gutter;
    if (inY && (y % 28) < 4 && ((x > 90 && x < 360) || (x > 440 && x < 710))) v = 40;
    const i = (y * w + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, v));
    d[i + 3] = 255;
  }
  return d;
}

test('symmetric spread: left, right and auto candidates', () => {
  const d = spread();
  const left = detectLines(d, 800, 600, {mode: 'left'});
  const right = detectLines(d, 800, 600, {mode: 'right'});
  const auto = detectLines(d, 800, 600, {mode: 'auto'});
  assert.equal(left.status, 'candidate');
  assert.equal(right.status, 'candidate');
  assert.equal(auto.status, 'candidate');
  assert.ok(Math.abs(left.corners[1][0] - 395) <= 16, `left gutter x=${left.corners[1][0]}`);
  assert.ok(Math.abs(right.corners[0][0] - 405) <= 16, `right gutter x=${right.corners[0][0]}`);
});

test('left page darker: seam stays at the gutter, not pulled inward', () => {
  const d = spread(800, 600, {leftBright: 165});
  const left = detectLines(d, 800, 600, {mode: 'left'});
  assert.equal(left.status, 'candidate');
  assert.ok(Math.abs(left.corners[1][0] - 395) <= 24, `left gutter x=${left.corners[1][0]}`);
});

test('left page much darker: left candidate does not span into right page', () => {
  const d = spread(800, 600, {leftBright: 140, bg: 90});
  const left = detectLines(d, 800, 600, {mode: 'left'});
  if (left.status === 'candidate') {
    assert.ok(left.corners[1][0] <= 460, `left gutter x=${left.corners[1][0]}`);
    assert.ok(left.corners[2][0] <= 480, `left BR x=${left.corners[2][0]}`);
  } else {
    assert.equal(left.status, 'manual');
    assert.ok(left.diagnostics, 'manual result carries diagnostics');
  }
});

test('uniform image: manual with diagnostics, never a wrong candidate', () => {
  const w = 400, h = 300, d = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = 200; d[4 * i + 3] = 255; }
  const r = detectLines(d, w, h, {mode: 'auto'});
  assert.equal(r.status, 'manual');
  assert.equal(r.corners, null);
  assert.ok(r.diagnostics);
  assert.equal(typeof r.diagnostics.considered, 'number');
});

test('candidate carries diagnostics counters', () => {
  const r = detectLines(spread(), 800, 600, {mode: 'auto'});
  assert.equal(r.status, 'candidate');
  assert.ok(r.diagnostics.considered > 0);
});
