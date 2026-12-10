import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inventoryAllEligibleImages,
  planByteBudgetedBatches,
  processByteBudgetedImages,
} from '../labs/combined/muse-v5107/src/pdf/v5/byte-budget-planner.js';

function makeSyntheticQpdfJson(imageCount, { oversizedCount = 0 } = {}) {
  const objects = {
    'obj:1 0 R': { value: { '/Type': '/Catalog', '/Pages': '2 0 R' } },
  };
  const xobj = {};
  let nextObj = 4;

  for (let i = 0; i < imageCount; i++) {
    const id = `obj:${nextObj} 0 R`;
    xobj[`/Im${i}`] = `${nextObj} 0 R`;
    const isMono = i % 3 === 0;
    objects[id] = {
      stream: {
        dict: isMono
          ? {
              '/Type': '/XObject',
              '/Subtype': '/Image',
              '/Width': 1600,
              '/Height': 2200,
              '/BitsPerComponent': 1,
              '/ColorSpace': '/DeviceGray',
              '/Filter': '/CCITTFaxDecode',
              '/DecodeParms': { '/K': -1, '/Columns': 1600 },
            }
          : {
              '/Type': '/XObject',
              '/Subtype': '/Image',
              '/Width': 200,
              '/Height': 200,
              '/BitsPerComponent': 8,
              '/ColorSpace': '/DeviceRGB',
              '/Filter': '/FlateDecode',
            },
      },
    };
    nextObj++;
  }

  for (let i = 0; i < oversizedCount; i++) {
    const id = `obj:${nextObj} 0 R`;
    xobj[`/Big${i}`] = `${nextObj} 0 R`;
    objects[id] = {
      stream: {
        dict: {
          '/Type': '/XObject',
          '/Subtype': '/Image',
          '/Width': 1400,
          '/Height': 1400,
          '/BitsPerComponent': 8,
          '/ColorSpace': '/DeviceRGB',
          '/Filter': '/FlateDecode',
        },
      },
    };
    nextObj++;
  }

  objects['obj:2 0 R'] = { value: { '/Type': '/Pages', '/Kids': ['3 0 R'], '/Count': 1 } };
  objects['obj:3 0 R'] = {
    value: {
      '/Type': '/Page',
      '/Parent': '2 0 R',
      '/Resources': { '/XObject': xobj },
    },
  };

  return { qpdf: [{ jsonversion: 2, pdfversion: '1.4' }, objects] };
}

test('inventory and process 8, 32, 100, 340, 500, and 1000 images under bounded byte budget', async () => {
  for (const count of [8, 32, 100, 340, 500, 1000]) {
    const doc = makeSyntheticQpdfJson(count, { oversizedCount: 2 });
    const inv = inventoryAllEligibleImages(doc, {
      guarded: true,
      maxSingleDecodedBytes: 4 * 1048576, // 200x200x3=120KB, 1600*2200/8=440KB, 1800x1800x3=9.72MB (skipped!)
    });
    assert.equal(inv.totalAdmitted, count, `expected all ${count} eligible images admitted`);
    assert.equal(inv.totalSkipped, 2, 'expected 2 oversized images skipped');
    assert.ok(inv.skipped.every((s) => s.reason === 'oversized-decoded-raster'));

    const batchBudget = 2 * 1048576;
    const batches = planByteBudgetedBatches(inv.admitted, {
      batchDecodedBudget: batchBudget,
      maxBatchImages: 8,
      maxSingleDecodedBytes: 4 * 1048576,
    });
    assert.ok(batches.length >= 1);
    for (const b of batches) {
      assert.ok(b.images.length <= 8);
      if (b.images.length > 1) {
        assert.ok(b.estimatedDecodedBytes <= batchBudget);
      }
    }

    const persisted = new Map();
    const res = await processByteBudgetedImages({
      batches,
      maxConcurrentWorkers: 2,
      extractBatch: async (ids) => Object.fromEntries(ids.map((id) => [id, new Uint8Array(64)])),
      encodeImage: async (spec) => ({
        ok: true,
        dict: spec.dict,
        bytes: new Uint8Array(32),
        decision: { id: spec.id, selected: 'exact-flate' },
      }),
      persistStream: async (id, dict, bytes) => {
        persisted.set(id, { dict, size: bytes.length });
      },
    });

    assert.equal(res.processedCount, count);
    assert.equal(res.acceptedCount, count);
    assert.equal(persisted.size, count);
    assert.ok(res.peakBatchDecodedBytes <= batchBudget);
  }
});

test('cancellation stops mid-batch cleanly', async () => {
  const doc = makeSyntheticQpdfJson(100);
  const inv = inventoryAllEligibleImages(doc);
  const batches = planByteBudgetedBatches(inv.admitted, { batchDecodedBudget: 1024 * 1024, maxBatchImages: 4 });
  const ac = new AbortController();
  let calls = 0;

  await assert.rejects(
    () =>
      processByteBudgetedImages({
        batches,
        signal: ac.signal,
        extractBatch: async (ids) => {
          calls++;
          if (calls === 2) ac.abort(new DOMException('Cancelled', 'AbortError'));
          return Object.fromEntries(ids.map((id) => [id, new Uint8Array(16)]));
        },
        encodeImage: async (spec) => ({
          ok: true,
          dict: spec.dict,
          bytes: new Uint8Array(8),
          decision: { id: spec.id, selected: 'exact-flate' },
        }),
        persistStream: async () => {},
      }),
    /AbortError|Cancelled/
  );
  assert.equal(calls, 2);
});
