// V5.10.2 — Bounded multipass patching: planning helpers (pure JS, no I/O).
// The 8-image limit becomes a PER-BATCH limit, not a total limit.
// Key facts established by probe (2026-12-09, QPDF WASM):
//   * QPDF renumbers ALL objects on every --update-from-json write, with or
//     without --object-streams=generate. A multipass loop MUST therefore
//     re-inspect the working file after every round and re-map the remaining
//     images by a renumber-proof identity (page index + XObject name + WxH),
//     never by object id carried across rounds.
//   * A patch round is bounded by image COUNT and by estimated patch-JSON
//     bytes; an image whose single cost exceeds the cap still gets its own
//     round (the cap bounds a round, it never blocks progress).
const MiB = 1048576;

// Base64 inflates stream bytes by 4/3; dict JSON + framing add a small tail.
export function estimatePatchBytes(encodedBytes, dictJsonBytes = 256) {
  return Math.ceil((encodedBytes ?? 0) * 4 / 3) + dictJsonBytes + 64;
}

// Split an ordered worklist into planned rounds. `encodedBytes` may be an
// estimate (decodedBytes * 0.6 is a reasonable prior for noisy scans);
// the runner re-checks the cap against ACTUAL encoded cost while encoding.
export function planPatchRounds(images, { maxImagesPerRound = 8, maxPatchBytesPerRound = 7 * MiB } = {}) {
  if (!Array.isArray(images)) throw Error('plan-images');
  if (!Number.isSafeInteger(maxImagesPerRound) || maxImagesPerRound < 1 || maxImagesPerRound > 64) throw Error('plan-batch');
  if (!Number.isSafeInteger(maxPatchBytesPerRound) || maxPatchBytesPerRound < 1) throw Error('plan-cap');
  const rounds = [];
  let round = [], bytes = 0;
  const flush = () => { if (round.length) rounds.push(round); round = []; bytes = 0; };
  for (const img of images) {
    const cost = estimatePatchBytes(img.encodedBytes ?? img.decodedBytes ?? 0);
    if (round.length && (round.length >= maxImagesPerRound || bytes + cost > maxPatchBytesPerRound)) flush();
    round.push(img); bytes += cost;
    // A single oversized image still completes its own round.
    if (bytes > maxPatchBytesPerRound) flush();
  }
  flush();
  return rounds;
}

// Memory-aware batch sizing: spend at most `budgetFraction` of currently
// available bytes on one round's decoded image data, clamped to [min,max].
// Returns a batch COUNT; the caller still enforces the patch-byte cap.
export function dynamicBatchSize({ availableBytes, avgDecodedBytes, minBatch = 1, maxBatch = 32, budgetFraction = 0.05 } = {}) {
  if (!Number.isFinite(availableBytes) || availableBytes <= 0) return minBatch;
  if (!Number.isFinite(avgDecodedBytes) || avgDecodedBytes <= 0) return minBatch;
  const budget = Math.max(2 * MiB, Math.min(16 * MiB, Math.floor(availableBytes * budgetFraction)));
  const n = Math.floor(budget / avgDecodedBytes);
  return Math.max(minBatch, Math.min(maxBatch, n || minBatch));
}

// Renumber-proof image identity: page order and XObject names survive a
// QPDF rewrite; object ids do not. Key = "pageIndex:name:WxH".
export function imageIdentity(pageIndex, name, w, h) {
  return `${pageIndex}:${name}:${w}x${h}`;
}

// Index QPDF --json pages[].images by identity. Values carry the CURRENT
// object id ("obj:N 0 R") for the working file the JSON describes.
export function indexImagesByIdentity(json) {
  const map = new Map();
  (json?.pages ?? []).forEach((p, pi) => {
    for (const im of p?.images ?? []) {
      const key = imageIdentity(pi, im.name, im.width, im.height);
      if (!map.has(key)) {
        map.set(key, {
          object: 'obj:' + im.object, pageIndex: pi, name: im.name,
          w: im.width, h: im.height, bpc: im.bitspercomponent,
          colorspace: im.colorspace, filter: im.filter,
        });
      }
    }
  });
  return map;
}
