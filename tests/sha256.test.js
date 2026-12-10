import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  hashBlob,
  hashBlobDetailed,
  hashBlobReference,
  hashBlobOptimized,
  hashBlobWebCrypto,
  hashBlobInWorker,
  admitWebCrypto,
  createSha256Tracker,
} from '../labs/combined/muse-v5107/src/pdf/v5/blob-sha256.js';

const shaNode = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

test('FIPS 180-4 known-answer vectors across all strategies', async () => {
  const vectors = [
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
    ['abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu', 'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1'],
  ];
  for (const [msg, expected] of vectors) {
    const blob = new Blob([msg]);
    for (const strategy of ['js-reference', 'js-optimized', 'webcrypto', 'adaptive']) {
      const res = await hashBlobDetailed(blob, { strategy });
      assert.equal(res.digest, expected, `${strategy} failed for "${msg}"`);
    }
    assert.equal(await hashBlob(blob), expected);
  }
});

test('boundary lengths (0, 1, 55, 56, 63, 64, 65, 119, 120, 127, 128, 129) and chunk boundaries', async () => {
  const lengths = [0, 1, 55, 56, 63, 64, 65, 119, 120, 127, 128, 129, 255, 256, 257];
  const chunkSizes = [64, 128, 1024];
  for (const len of lengths) {
    const bytes = crypto.randomBytes(len);
    const expected = shaNode(bytes);
    const blob = new Blob([bytes]);
    for (const chunkBytes of chunkSizes) {
      const ref = await hashBlobReference(blob, { chunkBytes });
      const opt = await hashBlobOptimized(blob, { chunkBytes });
      assert.equal(ref.digest, expected, `ref len=${len} chunk=${chunkBytes}`);
      assert.equal(opt.digest, expected, `opt len=${len} chunk=${chunkBytes}`);
    }
  }
});

test('randomized parity across multi-chunk inputs and repeated runs', async () => {
  for (let i = 0; i < 6; i++) {
    const len = 100000 + i * 37193;
    const bytes = crypto.randomBytes(len);
    const expected = shaNode(bytes);
    const blob = new Blob([bytes]);
    const ref = await hashBlobDetailed(blob, { strategy: 'js-reference', chunkBytes: 64 * 1024 });
    const opt = await hashBlobDetailed(blob, { strategy: 'js-optimized', chunkBytes: 64 * 1024 });
    const wc = await hashBlobDetailed(blob, { strategy: 'webcrypto' });
    const adp = await hashBlobDetailed(blob, { strategy: 'adaptive' });
    assert.equal(ref.digest, expected);
    assert.equal(opt.digest, expected);
    assert.equal(wc.digest, expected);
    assert.equal(adp.digest, expected);
  }
});

test('conservative WebCrypto memory admission and adaptive fallback', async () => {
  assert.equal(admitWebCrypto(1024, { webcryptoMaxBytes: 4096 }).admitted, true);
  assert.equal(admitWebCrypto(8192, { webcryptoMaxBytes: 4096 }).admitted, false);
  assert.equal(admitWebCrypto(3000, { webcryptoMaxBytes: 4096, budgetAvailableBytes: 4000 }).admitted, false);

  const bytes = crypto.randomBytes(300 * 1024);
  const blob = new Blob([bytes]);
  const expected = shaNode(bytes);

  const forcedJs = await hashBlobDetailed(blob, { strategy: 'adaptive', webcryptoMaxBytes: 64 * 1024 });
  assert.equal(forcedJs.algorithm, 'js-optimized');
  assert.equal(forcedJs.digest, expected);

  const allowedWc = await hashBlobDetailed(blob, { strategy: 'adaptive', webcryptoMaxBytes: 1024 * 1024 });
  assert.equal(allowedWc.algorithm, 'webcrypto');
  assert.equal(allowedWc.digest, expected);

  await assert.rejects(
    () => hashBlobWebCrypto(blob, { webcryptoMaxBytes: 64 * 1024 }),
    /webcrypto-rejected:exceeds-conservative-cap/
  );
});

test('cancellation aborts cleanly and tracker records metrics', async () => {
  const bytes = crypto.randomBytes(512 * 1024);
  const blob = new Blob([bytes]);
  const ac = new AbortController();
  ac.abort(new DOMException('User cancelled', 'AbortError'));
  await assert.rejects(() => hashBlobInWorker(blob, { signal: ac.signal }), /AbortError|User cancelled/);

  const tracker = createSha256Tracker();
  const r1 = await hashBlobInWorker(blob, { strategy: 'js-optimized' });
  const r2 = await hashBlobInWorker(blob, { strategy: 'adaptive' });
  tracker.record(r1);
  tracker.record(r2);
  const sum = tracker.summary();
  assert.equal(sum.calls, 2);
  assert.equal(sum.bytes, blob.size * 2);
  assert.ok(sum.wallMs >= 0);
  assert.ok(sum.readMs >= 0);
  assert.ok(sum.computeMs >= 0);
  assert.ok(sum.algorithms.includes('js-optimized'));
});
