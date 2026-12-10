// C19.6 — Byte-budgeted image inventory, batching, and bounded-memory execution.
// Replaces fixed 8-image limits with explicit decoded-raster admission, bounded
// batches, immediate buffer release, and streaming persistence for single-pass
// final reconstruction.

import { eligibleImages } from './embedded.js';
import { eligibleMonoImages } from './mono-embedded.js';

const MiB = 1048576;

export function estimateDecodedBytes(spec) {
  if (!spec || !Number.isSafeInteger(spec.w) || !Number.isSafeInteger(spec.h) || spec.w < 1 || spec.h < 1) {
    return 0;
  }
  if (spec.bits === 1) return Math.ceil(spec.w / 8) * spec.h;
  const c = Number.isSafeInteger(spec.c) && spec.c > 0 ? spec.c : 0;
  return spec.w * spec.h * c;
}

/**
 * Inventories ALL eligible monochrome and color/grayscale images without
 * arbitrary 8-image truncation, classifying oversized images as skipped with reasons.
 */
export function inventoryAllEligibleImages(
  sourceJson,
  {
    guarded = true,
    maxSingleDecodedBytes = 8 * MiB,
    maxTotalDecodedBudget = Infinity,
  } = {}
) {
  const colorSel = eligibleImages(sourceJson, { guarded, maxImages: Infinity });
  const monos = eligibleMonoImages(sourceJson);

  const seen = new Set();
  const combined = [];
  for (const s of [...monos, ...colorSel.images]) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    combined.push(s);
  }

  const admitted = [];
  const skipped = [];
  let totalDecodedBytes = 0;

  for (const spec of combined) {
    const decodedBytes = estimateDecodedBytes(spec);
    if (decodedBytes <= 0) {
      skipped.push({ id: spec.id, w: spec.w, h: spec.h, decodedBytes, reason: 'invalid-dimensions' });
      continue;
    }
    if (decodedBytes > maxSingleDecodedBytes) {
      skipped.push({ id: spec.id, w: spec.w, h: spec.h, decodedBytes, reason: 'oversized-decoded-raster' });
      continue;
    }
    if (totalDecodedBytes + decodedBytes > maxTotalDecodedBudget) {
      skipped.push({ id: spec.id, w: spec.w, h: spec.h, decodedBytes, reason: 'total-decoded-budget-exceeded' });
      continue;
    }
    totalDecodedBytes += decodedBytes;
    admitted.push({ ...spec, decodedBytes });
  }

  return {
    admitted,
    skipped,
    dictionarySkippedCounts: colorSel.skipped,
    totalFound: combined.length,
    totalAdmitted: admitted.length,
    totalSkipped: skipped.length,
    totalMonoAdmitted: admitted.filter((x) => x.bits === 1).length,
    totalDecodedBytes,
  };
}

/**
 * Packs admitted images into byte-budgeted extraction/processing batches.
 */
export function planByteBudgetedBatches(
  admitted,
  {
    batchDecodedBudget = 4 * MiB,
    maxBatchImages = 8,
    maxSingleDecodedBytes = 8 * MiB,
  } = {}
) {
  if (!Array.isArray(admitted)) throw Error('invalid-admitted-list');
  if (!Number.isSafeInteger(batchDecodedBudget) || batchDecodedBudget < 1) throw Error('invalid-batch-budget');
  if (!Number.isSafeInteger(maxBatchImages) || maxBatchImages < 1) throw Error('invalid-batch-count');

  const batches = [];
  let current = [];
  let currentBytes = 0;

  const flush = () => {
    if (current.length) {
      batches.push({ images: current, estimatedDecodedBytes: currentBytes });
      current = [];
      currentBytes = 0;
    }
  };

  for (const spec of admitted) {
    const n = spec.decodedBytes ?? estimateDecodedBytes(spec);
    if (n < 1 || n > maxSingleDecodedBytes) continue;
    if (current.length && (current.length >= maxBatchImages || currentBytes + n > batchDecodedBudget)) {
      flush();
    }
    current.push(spec);
    currentBytes += n;
    if (n >= batchDecodedBudget) flush();
  }
  flush();

  return batches;
}

/**
 * Processes byte-budgeted batches with bounded worker concurrency, immediate
 * decoded-buffer release, and streaming persistence for single-pass reconstruction.
 */
export async function processByteBudgetedImages({
  batches,
  extractBatch,
  encodeImage,
  persistStream,
  maxConcurrentWorkers = 2,
  signal = new AbortController().signal,
} = {}) {
  const decisions = [];
  const runtimeSkipped = [];
  let processedCount = 0;
  let acceptedCount = 0;
  let peakBatchDecodedBytes = 0;
  let persistedBytes = 0;

  for (const batch of batches) {
    signal.throwIfAborted();
    peakBatchDecodedBytes = Math.max(peakBatchDecodedBytes, batch.estimatedDecodedBytes);

    let bundle = await extractBatch(batch.images.map((x) => x.id));
    try {
      // Bounded concurrency within the current batch
      const queue = [...batch.images];
      const workers = Array.from({ length: Math.min(maxConcurrentWorkers, queue.length) }, async () => {
        while (queue.length) {
          signal.throwIfAborted();
          const spec = queue.shift();
          if (!spec) break;
          processedCount++;
          try {
            const res = await encodeImage(spec, bundle);
            if (!res?.ok) {
              const reason = res?.error ?? 'encode-rejected';
              decisions.push({ id: spec.id, selected: 'original', reason });
              runtimeSkipped.push({ id: spec.id, reason });
              continue;
            }
            if (res.bytes && res.dict) {
              await persistStream(spec.id, res.dict, res.bytes, res.decision);
              persistedBytes += res.bytes.byteLength ?? res.bytes.length ?? 0;
              acceptedCount++;
            }
            if (res.decision) decisions.push(res.decision);
          } catch (e) {
            signal.throwIfAborted();
            const reason = String(e?.message ?? e).slice(0, 120);
            decisions.push({ id: spec.id, selected: 'original', reason });
            runtimeSkipped.push({ id: spec.id, reason });
          }
        }
      });
      // Wait for all in-flight writes/encodes before the caller removes staging.
      const settled=await Promise.allSettled(workers);
      const failed=settled.find(r=>r.status==='rejected');
      if(failed)throw failed.reason;
      signal.throwIfAborted();
    } finally {
      // Release extracted batch buffers immediately before next batch
      bundle = null;
    }
  }

  return {
    processedCount,
    acceptedCount,
    peakBatchDecodedBytes,
    persistedBytes,
    decisions,
    runtimeSkipped,
  };
}
