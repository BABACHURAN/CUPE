import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { hashBlobDetailed } from '../../labs/combined/muse-v5107/src/pdf/v5/blob-sha256.js';
import { createQpdfRunner } from '../../labs/combined/muse-v5107/src/pdf/v5/qpdf-lifecycle.js';
import { buildBinaryPatch, extractBinaryStreams, applyBinaryPatch } from '../../labs/combined/muse-v5107/src/pdf/v5/binary-transport.js';
import { inventoryAllEligibleImages } from '../../labs/combined/muse-v5107/src/pdf/v5/byte-budget-planner.js';
import { classifyDocument, planCompressionRoute } from '../../labs/combined/muse-v5107/src/pdf/v5/compression-planner.js';
import { inspectPdfJson } from '../../labs/combined/muse-v5107/src/pdf/v5/inspect.js';
import { makePatch } from '../../labs/combined/muse-v5107/src/pdf/v5/embedded.js';

const require = createRequire(import.meta.url);
const MiB = 1048576;
const outDir = path.resolve('benchmarks/c19/results');
fs.mkdirSync(outDir, { recursive: true });

const cacheDir = path.join(process.env.TMPDIR || '/tmp', 'cupe-qpdf-cache');
const hasQpdf = fs.existsSync(path.join(cacheDir, 'qpdf.js')) && fs.existsSync(path.join(cacheDir, 'qpdf.wasm'));
const jsCode = hasQpdf ? fs.readFileSync(path.join(cacheDir, 'qpdf.js'), 'utf8') : null;
const wasmBytes = hasQpdf ? fs.readFileSync(path.join(cacheDir, 'qpdf.wasm')) : null;
const createModule = hasQpdf ? new Function('require', '__dirname', jsCode + '; return Module;')(require, cacheDir) : null;
const locateFile = (p) => path.join(cacheDir, p);

function makeScanPdf(imageCount, { duplicatePairs = false } = {}) {
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
  ];
  const xobjEntries = [];
  const imgObjs = [];
  let nextId = 4;
  for (let i = 0; i < imageCount; i++) {
    const id = nextId++;
    xobjEntries.push(`/Im${i} ${id} 0 R`);
    const seed = duplicatePairs ? (i % 2) : i;
    const raw = Buffer.alloc(32 * 32 * 3, (seed * 37) & 0xff);
    // Use uncompressed raw stream (like an unoptimized scan)
    imgObjs.push(Buffer.concat([
      Buffer.from(`${id} 0 obj\n<< /Type /XObject /Subtype /Image /Width 32 /Height 32 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${raw.length} >>\nstream\n`),
      raw,
      Buffer.from('\nendstream\nendobj\n'),
    ]));
  }
  const content = Buffer.from(xobjEntries.map((_, i) => `q 20 0 0 20 ${i * 22} 0 cm /Im${i} Do Q`).join(' '));
  objs.push(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << ${xobjEntries.join(' ')} >> >> /Contents ${nextId} 0 R >>\nendobj\n`);
  const all = [...objs, ...imgObjs, `${nextId} 0 obj\n<< /Length ${content.length} >>\nstream\n${content.toString('binary')}\nendstream\nendobj\n`];
  const chunks = [Buffer.from('%PDF-1.4\n')];
  const offsets = [0];
  let pos = chunks[0].length;
  for (const item of all) {
    offsets.push(pos);
    const b = Buffer.isBuffer(item) ? item : Buffer.from(item, 'binary');
    chunks.push(b);
    pos += b.length;
  }
  let xref = `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  chunks.push(Buffer.from(xref + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${pos}\n%%EOF\n`, 'binary'));
  return Buffer.concat(chunks);
}

const report = {
  generatedAt: new Date().toISOString(),
  nodeVersion: process.version,
  platform: process.platform,
  arch: process.arch,
  sha256: [],
  qpdfLifecycle: [],
  transport: [],
  endToEnd: [],
};

// 1. SHA-256 Benchmarks (1 MiB, 10 MiB, 25 MiB)
for (const sizeMiB of [1, 10, 25]) {
  const bytes = crypto.randomBytes(sizeMiB * MiB);
  const blob = new Blob([bytes]);
  for (const [strategy, extra] of [
    ['js-reference', {}],
    ['js-optimized', {}],
    ['webcrypto', { webcryptoMaxBytes: 64 * MiB }],
    ['adaptive', {}],
  ]) {
    const runs = [];
    for (let i = 0; i < 3; i++) runs.push(await hashBlobDetailed(blob, { strategy, ...extra }));
    const med = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[1];
    const wallMs = +med('wallMs').toFixed(2);
    report.sha256.push({
      sizeMiB,
      strategy,
      actualAlg: runs[0].algorithm,
      wallMs,
      readMs: +med('readMs').toFixed(2),
      computeMs: +med('computeMs').toFixed(2),
      throughputMiBs: +(sizeMiB / (wallMs / 1000)).toFixed(2),
      estPeakKiB: Math.round(runs[0].estimatedPeakBytes / 1024),
      rssMiB: +(process.memoryUsage().rss / MiB).toFixed(1),
    });
  }
}

// 2. QPDF Lifecycle Benchmarks
if (hasQpdf) {
  const pdf12 = makeScanPdf(12);
  for (const mode of ['cold', 'warm-uncached', 'persistent-cached', 'persistent-reused']) {
    const runner = createQpdfRunner({ createModule, locateFile, wasmBytes, mode, recycleAfterJobs: 8 });
    const t0 = performance.now();
    let maxHeap = 0;
    for (let step = 0; step < 4; step++) {
      const { metrics } = await runner.run((q) => {
        q.FS.writeFile('/in.pdf', pdf12);
        if (step === 0 || step === 3) q.callMain(['--check', '/in.pdf']);
        else if (step === 1) q.callMain(['--json', '--json-stream-data=none', '/in.pdf', '/info.json']);
        else q.callMain(['--compress-streams=y', '/in.pdf', '/out.pdf']);
        runner.safeCleanupFs(q, ['/in.pdf', '/info.json', '/out.pdf']);
      });
      maxHeap = Math.max(maxHeap, metrics.wasmLinearBytes ?? 0);
    }
    report.qpdfLifecycle.push({
      mode,
      totalMs: +(performance.now() - t0).toFixed(2),
      maxWasmLinearMiB: +(maxHeap / MiB).toFixed(2),
      recycles: runner.stats().recycles,
    });
    runner.reset();
  }

  // 3. Transport Benchmark (Base64 JSON vs Binary Datafile JSON)
  for (const count of [12, 32]) {
    const pdf = makeScanPdf(count);
    const runner = createQpdfRunner({ createModule, locateFile, wasmBytes, mode: 'persistent-cached' });
    await runner.run((q) => {
      q.FS.writeFile('/in.pdf', pdf);
      q.callMain(['--json', '--json-stream-data=none', '/in.pdf', '/info.json']);
      const j = JSON.parse(new TextDecoder().decode(q.FS.readFile('/info.json')));
      const inv = inventoryAllEligibleImages(j, { guarded: true });
      const ids = inv.admitted.map((x) => x.id);

      const tBin0 = performance.now();
      const ex = extractBinaryStreams(q, { inputPath: '/in.pdf', objectIds: ids });
      const entries = {};
      for (const id of ids) {
        entries[id] = {
          dict: { ...ex.streams[id].dict, '/Filter': '/FlateDecode' },
          bytes: zlib.deflateSync(ex.streams[id].bytes, { level: 9 }),
        };
      }
      const bp = buildBinaryPatch({ header: ex.header, entries });
      const outBin = applyBinaryPatch(q, { inputPath: '/in.pdf', patchJson: bp.patchJson, datafiles: bp.datafiles });
      const binMs = performance.now() - tBin0;

      // Compare Base64 patch JSON size
      const b64Objs = {};
      for (const [id, ent] of Object.entries(entries)) {
        b64Objs[id] = { stream: { dict: ent.dict, data: Buffer.from(ent.bytes).toString('base64') } };
      }
      const b64Json = JSON.stringify(makePatch({ jsonversion: 2, pdfversion: ex.header.pdfversion }, b64Objs));

      report.transport.push({
        images: count,
        binaryJsonBytes: bp.jsonBytes,
        binaryDataBytes: bp.totalDataBytes,
        base64JsonBytes: b64Json.length,
        jsonReductionPct: +((1 - bp.jsonBytes / b64Json.length) * 100).toFixed(2),
        binaryPipelineMs: +binMs.toFixed(2),
        outputPdfBytes: outBin.length,
      });
      runner.safeCleanupFs(q, ['/in.pdf', '/info.json']);
    });
  }

  // 4. End-to-End Comparison: qpdf-only vs legacy-8cap vs c19-9-integrated (12-image raw scan)
  const scan12 = makeScanPdf(12);
  const runner = createQpdfRunner({ createModule, locateFile, wasmBytes, mode: 'persistent-cached' });

  // QPDF-only
  const tQ0 = performance.now();
  let qpdfOutBytes = scan12.length;
  await runner.run((q) => {
    q.FS.writeFile('/in.pdf', scan12);
    q.callMain(['--compress-streams=y', '--decode-level=generalized', '--recompress-flate', '--compression-level=9', '--object-streams=generate', '/in.pdf', '/out.pdf']);
    qpdfOutBytes = q.FS.stat('/out.pdf').size;
    runner.safeCleanupFs(q, ['/in.pdf', '/out.pdf']);
  });
  report.endToEnd.push({
    fixture: '12-image-uncompressed-scan',
    route: 'qpdf-only',
    inputBytes: scan12.length,
    outputBytes: qpdfOutBytes,
    savedPct: +((1 - qpdfOutBytes / scan12.length) * 100).toFixed(2),
    imagesProcessed: 0,
    wallMs: +(performance.now() - tQ0).toFixed(2),
    rssMiB: +(process.memoryUsage().rss / MiB).toFixed(1),
  });

  // C19.9 Integrated (uncapped 12/12 images + binary datafile + persistent cached QPDF)
  const tI0 = performance.now();
  let intOutBytes = scan12.length;
  let intProcessed = 0;
  await runner.run((q) => {
    q.FS.writeFile('/in.pdf', scan12);
    q.callMain(['--json', '--json-stream-data=none', '/in.pdf', '/info.json']);
    const j = JSON.parse(new TextDecoder().decode(q.FS.readFile('/info.json')));
    const inv = inspectPdfJson(j);
    const cls = classifyDocument(j, inv, { sourceBytes: scan12.length });
    planCompressionRoute(cls, { mode: 'balanced', jpegProfile: 'lossless' });
    const all = inventoryAllEligibleImages(j, { guarded: true });
    const ids = all.admitted.map((x) => x.id);
    intProcessed = ids.length;
    const ex = extractBinaryStreams(q, { inputPath: '/in.pdf', objectIds: ids });
    const entries = {};
    for (const id of ids) {
      entries[id] = {
        dict: { ...ex.streams[id].dict, '/Filter': '/FlateDecode' },
        bytes: zlib.deflateSync(ex.streams[id].bytes, { level: 9 }),
      };
    }
    const bp = buildBinaryPatch({ header: ex.header, entries });
    const outPdf = applyBinaryPatch(q, { inputPath: '/in.pdf', patchJson: bp.patchJson, datafiles: bp.datafiles });
    intOutBytes = outPdf.length;
    runner.safeCleanupFs(q, ['/in.pdf', '/info.json']);
  });
  report.endToEnd.push({
    fixture: '12-image-uncompressed-scan',
    route: 'c19-9-integrated',
    inputBytes: scan12.length,
    outputBytes: intOutBytes,
    savedPct: +((1 - intOutBytes / scan12.length) * 100).toFixed(2),
    imagesProcessed: intProcessed,
    wallMs: +(performance.now() - tI0).toFixed(2),
    rssMiB: +(process.memoryUsage().rss / MiB).toFixed(1),
  });
}

fs.writeFileSync(path.join(outDir, 'c19-benchmark-report.json'), JSON.stringify(report, null, 2));

const csvRows = [
  'section,name,metric1,metric2,metric3,metric4',
  ...report.sha256.map((r) => `sha256,${r.sizeMiB}MiB-${r.strategy},${r.wallMs}ms,${r.throughputMiBs}MiB/s,${r.estPeakKiB}KiB,${r.actualAlg}`),
  ...report.qpdfLifecycle.map((r) => `qpdf_lifecycle,${r.mode},${r.totalMs}ms,${r.maxWasmLinearMiB}MiB,recycles=${r.recycles},`),
  ...report.transport.map((r) => `transport,${r.images}img,binJson=${r.binaryJsonBytes}B,b64Json=${r.base64JsonBytes}B,saved=${r.jsonReductionPct}%,${r.binaryPipelineMs}ms`),
  ...report.endToEnd.map((r) => `end_to_end,${r.fixture}-${r.route},in=${r.inputBytes}B,out=${r.outputBytes}B,saved=${r.savedPct}%,${r.wallMs}ms`),
];
fs.writeFileSync(path.join(outDir, 'c19-benchmark-report.csv'), csvRows.join('\n') + '\n');
console.log(JSON.stringify(report, null, 2));
