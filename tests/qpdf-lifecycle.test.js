import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  createQpdfRunner,
  createInspectionCache,
} from '../labs/combined/muse-v5107/src/pdf/v5/qpdf-lifecycle.js';

const require = createRequire(import.meta.url);
const cacheDir = path.join(process.env.TMPDIR || '/tmp', 'cupe-qpdf-cache');
const hasPinnedQpdf = fs.existsSync(path.join(cacheDir, 'qpdf.js')) && fs.existsSync(path.join(cacheDir, 'qpdf.wasm'));

function makeMinimalPdf() {
  const body =
    '%PDF-1.4\n' +
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n' +
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>\nendobj\n';
  const xrefOff = body.length;
  const xref =
    'xref\n0 4\n' +
    '0000000000 65535 f \n' +
    '0000000009 00000 n \n' +
    '0000000058 00000 n \n' +
    '0000000115 00000 n \n';
  const trailer = `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xrefOff}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer);
}

test('createInspectionCache bounds entries and refreshes LRU order', () => {
  const cache = createInspectionCache(2);
  cache.set('a', { pages: 1 });
  cache.set('b', { pages: 2 });
  assert.deepEqual(cache.get('a'), { pages: 1 }); // 'a' refreshed, 'b' is oldest
  cache.set('c', { pages: 3 });
  assert.equal(cache.get('b'), null);
  assert.deepEqual(cache.get('a'), { pages: 1 });
  assert.deepEqual(cache.get('c'), { pages: 3 });
  assert.equal(cache.size, 2);
});

test('QPDF lifecycle modes: cold, warm-uncached, persistent-cached, persistent-reused + error recovery + recycling', { skip: !hasPinnedQpdf }, async () => {
  const jsCode = fs.readFileSync(path.join(cacheDir, 'qpdf.js'), 'utf8');
  const wasmBytes = fs.readFileSync(path.join(cacheDir, 'qpdf.wasm'));
  const createModule = new Function('require', '__dirname', jsCode + '; return Module;')(require, cacheDir);
  const locateFile = (p) => path.join(cacheDir, p);
  const pdf = makeMinimalPdf();

  const summary = {};
  for (const mode of ['cold', 'warm-uncached', 'persistent-cached', 'persistent-reused']) {
    const runner = createQpdfRunner({
      createModule,
      locateFile,
      wasmBytes,
      mode,
      recycleAfterJobs: 2,
      recycleMaxHeapBytes: 64 * 1048576,
    });

    const t0 = performance.now();
    // 4 phases: check, inspect, compress, check again
    for (let step = 0; step < 4; step++) {
      const { value, metrics } = await runner.run((q) => {
        q.FS.writeFile('/in.pdf', pdf);
        let code = 0;
        if (step === 0 || step === 3) {
          code = q.callMain(['--check', '/in.pdf']);
        } else if (step === 1) {
          code = q.callMain(['--json', '--json-stream-data=none', '/in.pdf', '/info.json']);
          assert.ok(q.FS.stat('/info.json').size > 100);
        } else {
          code = q.callMain(['--compress-streams=y', '/in.pdf', '/out.pdf']);
          assert.ok(q.FS.stat('/out.pdf').size > 50);
        }
        runner.safeCleanupFs(q, ['/in.pdf', '/info.json', '/out.pdf']);
        return code;
      });
      assert.equal(value, 0);
      assert.ok(metrics.wasmLinearBytes >= 16 * 1048576);
    }
    const totalMs = performance.now() - t0;
    const stats = runner.stats();
    if (mode === 'persistent-reused') {
      // 4 jobs with recycleAfterJobs: 2 -> 1 recycle after job 2
      assert.equal(stats.recycles, 1);
    }
    summary[mode] = { totalMs: +totalMs.toFixed(2), recycles: stats.recycles };
    runner.reset();
  }

  // Test error recovery in persistent-reused mode: invalid PDF must trigger recycle and next valid job must succeed
  const reusedRunner = createQpdfRunner({ createModule, locateFile, wasmBytes, mode: 'persistent-reused' });
  await assert.rejects(() =>
    reusedRunner.run((q) => {
      q.FS.writeFile('/bad.pdf', Buffer.from('not-a-pdf'));
      let code = 0;
      try {
        code = q.callMain(['--check', '/bad.pdf']);
      } catch (e) {
        code = e?.status ?? 1;
      } finally {
        reusedRunner.safeCleanupFs(q, ['/bad.pdf']);
      }
      if (code !== 0) throw Error('qpdf-exit-' + code);
    })
  );
  assert.equal(reusedRunner.stats().recycles, 1);
  const okAfterErr = await reusedRunner.run((q) => {
    q.FS.writeFile('/in.pdf', pdf);
    const code = q.callMain(['--check', '/in.pdf']);
    reusedRunner.safeCleanupFs(q, ['/in.pdf']);
    return code;
  });
  assert.equal(okAfterErr.value, 0);
  console.log('C19.4 QPDF 4-phase lifecycle benchmark (ms):', summary);
});
