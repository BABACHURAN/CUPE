// Incremental & Adaptive Hybrid SHA-256 for Blob inputs (FIPS 180-4).
// Supports:
//  - 'js-reference': original incremental JS implementation (baseline for benchmarking)
//  - 'js-optimized': hoisted Int32Array compression, indexed state loads, reusable W & tail
//  - 'webcrypto': native crypto.subtle.digest (only when conservative memory admission passes)
//  - 'adaptive': uses 'webcrypto' within conservative memory admission, else 'js-optimized'

const K_UINT = Uint32Array.from([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const K_INT = new Int32Array(K_UINT.buffer);
const H_INIT_UINT = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const H_INIT_INT = Int32Array.from(H_INIT_UINT);

const MAX_BLOB_BYTES = 512 * 1048576;
export const DEFAULT_CHUNK_BYTES = 256 * 1024;
// Conservative admission cap for whole-buffer WebCrypto digest: avoids large single ArrayBuffer spikes on 4 GiB devices.
export const DEFAULT_WEBCRYPTO_MAX_BYTES = 4 * 1048576;

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

function validateShaArgs(blob, chunkBytes) {
  if (
    !(blob instanceof Blob) ||
    blob.size > MAX_BLOB_BYTES ||
    !Number.isSafeInteger(chunkBytes) ||
    chunkBytes < 64 ||
    chunkBytes > 1048576 ||
    chunkBytes % 64
  ) {
    throw Error('sha-layout');
  }
}

function formatHex(H) {
  let out = '';
  for (let i = 0; i < 8; i++) out += (H[i] >>> 0).toString(16).padStart(8, '0');
  return out;
}

/**
 * Hoisted 64-byte compression block using Int32Array state and reusable W schedule.
 */
function compressBlockOpt(H, W, bytes, off) {
  for (let j = 0; j < 16; j++) {
    const i = off + (j << 2);
    W[j] = (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
  }
  for (let j = 16; j < 64; j++) {
    const x = W[j - 15];
    const y = W[j - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    W[j] = (W[j - 16] + s0 + W[j - 7] + s1) | 0;
  }

  let a = H[0], b = H[1], c = H[2], d = H[3];
  let e = H[4], f = H[5], g = H[6], h = H[7];

  for (let j = 0; j < 64; j++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + K_INT[j] + W[j]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) | 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) | 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) | 0;
  }

  H[0] = (H[0] + a) | 0;
  H[1] = (H[1] + b) | 0;
  H[2] = (H[2] + c) | 0;
  H[3] = (H[3] + d) | 0;
  H[4] = (H[4] + e) | 0;
  H[5] = (H[5] + f) | 0;
  H[6] = (H[6] + g) | 0;
  H[7] = (H[7] + h) | 0;
}

/**
 * Legacy incremental JS reference implementation (preserved for A/B benchmarking).
 */
export async function hashBlobReference(blob, { signal = new AbortController().signal, chunkBytes = DEFAULT_CHUNK_BYTES } = {}) {
  validateShaArgs(blob, chunkBytes);
  const tStart = performance.now();
  let readMs = 0;
  let computeMs = 0;
  const H = Uint32Array.from(H_INIT_UINT);
  const W = new Uint32Array(64);
  function block(bytes, off) {
    for (let j = 0; j < 16; j++) {
      const i = off + 4 * j;
      W[j] = (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
    }
    for (let j = 16; j < 64; j++) {
      const x = W[j - 15], y = W[j - 2];
      W[j] = (W[j - 16] + (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) + W[j - 7] + (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10))) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let j = 0; j < 64; j++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K_UINT[j] + W[j]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  let tail = new Uint8Array(0);
  for (let at = 0; at < blob.size; at += chunkBytes) {
    signal.throwIfAborted();
    const r0 = performance.now();
    const a = new Uint8Array(await blob.slice(at, at + chunkBytes).arrayBuffer());
    readMs += performance.now() - r0;
    const c0 = performance.now();
    const merged = tail.length ? new Uint8Array(tail.length + a.length) : a;
    if (tail.length) { merged.set(tail); merged.set(a, tail.length); }
    let i = 0;
    for (; i + 64 <= merged.length; i += 64) block(merged, i);
    tail = merged.slice(i);
    computeMs += performance.now() - c0;
  }
  signal.throwIfAborted();
  const c0 = performance.now();
  const pad = new Uint8Array(tail.length < 56 ? 64 : 128);
  pad.set(tail);
  pad[tail.length] = 128;
  const dv = new DataView(pad.buffer);
  dv.setUint32(pad.length - 8, Math.floor(blob.size / 536870912));
  dv.setUint32(pad.length - 4, (blob.size * 8) >>> 0);
  for (let i = 0; i < pad.length; i += 64) block(pad, i);
  const digest = formatHex(H);
  computeMs += performance.now() - c0;
  const wallMs = performance.now() - tStart;
  return {
    digest,
    algorithm: 'js-reference',
    bytes: blob.size,
    readMs,
    computeMs,
    wallMs,
    estimatedPeakBytes: chunkBytes * 2 + 1024,
    observedHeapBytes: performance.memory?.usedJSHeapSize ?? null,
  };
}

/**
 * Optimized incremental JS SHA-256 with hoisted compression, Int32Array arithmetic,
 * reusable message schedule, and reusable 128-byte tail/padding buffer.
 */
export async function hashBlobOptimized(blob, { signal = new AbortController().signal, chunkBytes = DEFAULT_CHUNK_BYTES } = {}) {
  validateShaArgs(blob, chunkBytes);
  const tStart = performance.now();
  let readMs = 0;
  let computeMs = 0;
  const H = new Int32Array(H_INIT_INT);
  const W = new Int32Array(64);
  const tail = new Uint8Array(128);
  let tailLen = 0;

  for (let at = 0; at < blob.size; at += chunkBytes) {
    signal.throwIfAborted();
    const r0 = performance.now();
    const a = new Uint8Array(await blob.slice(at, at + chunkBytes).arrayBuffer());
    readMs += performance.now() - r0;

    const c0 = performance.now();
    const len = a.length;
    let off = 0;
    if (tailLen > 0) {
      const need = 64 - tailLen;
      if (len >= need) {
        tail.set(a.subarray(0, need), tailLen);
        compressBlockOpt(H, W, tail, 0);
        off = need;
        tailLen = 0;
      } else {
        tail.set(a, tailLen);
        tailLen += len;
        computeMs += performance.now() - c0;
        continue;
      }
    }
    while (off + 64 <= len) {
      compressBlockOpt(H, W, a, off);
      off += 64;
    }
    if (off < len) {
      tail.set(a.subarray(off), 0);
      tailLen = len - off;
    }
    computeMs += performance.now() - c0;
  }

  signal.throwIfAborted();
  const c0 = performance.now();
  tail[tailLen++] = 0x80;
  const padLen = tailLen <= 56 ? 64 : 128;
  tail.fill(0, tailLen, padLen - 8);
  const hi = Math.floor(blob.size / 0x20000000);
  const lo = (blob.size * 8) >>> 0;
  tail[padLen - 8] = (hi >>> 24) & 0xff;
  tail[padLen - 7] = (hi >>> 16) & 0xff;
  tail[padLen - 6] = (hi >>> 8) & 0xff;
  tail[padLen - 5] = hi & 0xff;
  tail[padLen - 4] = (lo >>> 24) & 0xff;
  tail[padLen - 3] = (lo >>> 16) & 0xff;
  tail[padLen - 2] = (lo >>> 8) & 0xff;
  tail[padLen - 1] = lo & 0xff;
  compressBlockOpt(H, W, tail, 0);
  if (padLen === 128) compressBlockOpt(H, W, tail, 64);
  const digest = formatHex(H);
  computeMs += performance.now() - c0;

  const wallMs = performance.now() - tStart;
  return {
    digest,
    algorithm: 'js-optimized',
    bytes: blob.size,
    readMs,
    computeMs,
    wallMs,
    estimatedPeakBytes: Math.min(blob.size, chunkBytes) + 1024,
    observedHeapBytes: performance.memory?.usedJSHeapSize ?? null,
  };
}

/**
 * Conservative memory admission check for whole-buffer WebCrypto digest.
 * Never assumes navigator.deviceMemory reflects available physical RAM.
 */
export function admitWebCrypto(blobSize, { webcryptoMaxBytes = DEFAULT_WEBCRYPTO_MAX_BYTES, budgetAvailableBytes = null } = {}) {
  if (!globalThis.crypto?.subtle?.digest) return { admitted: false, reason: 'webcrypto-unavailable' };
  if (blobSize > webcryptoMaxBytes) return { admitted: false, reason: 'exceeds-conservative-cap' };
  if (budgetAvailableBytes !== null && blobSize * 2 > budgetAvailableBytes) {
    return { admitted: false, reason: 'exceeds-memory-budget' };
  }
  return { admitted: true, reason: 'admitted' };
}

/**
 * Native WebCrypto SHA-256 for blobs that pass conservative memory admission.
 */
export async function hashBlobWebCrypto(blob, { signal = new AbortController().signal, webcryptoMaxBytes = DEFAULT_WEBCRYPTO_MAX_BYTES, budgetAvailableBytes = null } = {}) {
  validateShaArgs(blob, DEFAULT_CHUNK_BYTES);
  const adm = admitWebCrypto(blob.size, { webcryptoMaxBytes, budgetAvailableBytes });
  if (!adm.admitted) throw Error('webcrypto-rejected:' + adm.reason);
  const tStart = performance.now();
  signal.throwIfAborted();
  const r0 = performance.now();
  const buf = await blob.arrayBuffer();
  const readMs = performance.now() - r0;
  signal.throwIfAborted();
  const c0 = performance.now();
  const digestBuf = await globalThis.crypto.subtle.digest('SHA-256', buf);
  const digest = Array.from(new Uint8Array(digestBuf), v => v.toString(16).padStart(2, '0')).join('');
  const computeMs = performance.now() - c0;
  signal.throwIfAborted();
  return {
    digest,
    algorithm: 'webcrypto',
    bytes: blob.size,
    readMs,
    computeMs,
    wallMs: performance.now() - tStart,
    estimatedPeakBytes: blob.size + 64,
    observedHeapBytes: performance.memory?.usedJSHeapSize ?? null,
  };
}

/**
 * Detailed SHA-256 hashing with strategy selection ('adaptive', 'js-optimized', 'js-reference', 'webcrypto').
 */
export async function hashBlobDetailed(blob, opts = {}) {
  const { strategy = 'adaptive', signal = new AbortController().signal, chunkBytes = DEFAULT_CHUNK_BYTES, webcryptoMaxBytes = DEFAULT_WEBCRYPTO_MAX_BYTES, budgetAvailableBytes = null } = opts;
  validateShaArgs(blob, chunkBytes);
  if (strategy === 'js-reference') return hashBlobReference(blob, { signal, chunkBytes });
  if (strategy === 'js-optimized') return hashBlobOptimized(blob, { signal, chunkBytes });
  if (strategy === 'webcrypto') return hashBlobWebCrypto(blob, { signal, webcryptoMaxBytes, budgetAvailableBytes });
  if (strategy === 'adaptive') {
    const adm = admitWebCrypto(blob.size, { webcryptoMaxBytes, budgetAvailableBytes });
    if (adm.admitted) {
      return hashBlobWebCrypto(blob, { signal, webcryptoMaxBytes, budgetAvailableBytes });
    }
    return hashBlobOptimized(blob, { signal, chunkBytes });
  }
  throw Error('unknown-sha-strategy:' + strategy);
}

/**
 * Backwards-compatible hashBlob API returning hex digest string.
 */
export async function hashBlob(blob, opts = {}) {
  const res = await hashBlobDetailed(blob, {strategy:'js-reference',...opts});
  return res.digest;
}

/**
 * Tracks SHA-256 calls, bytes, timings, algorithm selection, and cancellation latency across a run.
 */
export function createSha256Tracker() {
  const records = [];
  return {
    record(entry) {
      records.push(entry);
    },
    summary() {
      const calls = records.length;
      const bytes = records.reduce((s, r) => s + (r.bytes ?? 0), 0);
      const readMs = records.reduce((s, r) => s + (r.readMs ?? 0), 0);
      const computeMs = records.reduce((s, r) => s + (r.computeMs ?? 0), 0);
      const wallMs = records.reduce((s, r) => s + (r.wallMs ?? 0), 0);
      const algorithms = [...new Set(records.map(r => r.algorithm).filter(Boolean))];
      const maxEstimatedPeakBytes = records.reduce((m, r) => Math.max(m, r.estimatedPeakBytes ?? 0), 0);
      const maxObservedHeapBytes = records.reduce((m, r) => Math.max(m, r.observedHeapBytes ?? 0), 0) || null;
      const cancelLatencies = records.map(r => r.cancelLatencyMs).filter(v => typeof v === 'number');
      return {
        calls,
        bytes,
        readMs,
        computeMs,
        wallMs,
        throughputMiBs: wallMs > 0 ? (bytes / 1048576) / (wallMs / 1000) : null,
        algorithms,
        maxEstimatedPeakBytes,
        maxObservedHeapBytes,
        cancelLatencyMs: cancelLatencies.length ? Math.max(...cancelLatencies) : null,
        records,
      };
    },
  };
}

/**
 * Executes SHA-256 in a dedicated Web Worker when available, terminating immediately on AbortSignal.
 * Falls back to in-process hashBlobDetailed when Web Worker is unavailable (e.g. Node unit tests).
 */
export function hashBlobInWorker(blob, opts = {}) {
  const {
    signal = new AbortController().signal,
    workerUrl = new URL('./sha256-worker.js', import.meta.url),
    ...rest
  } = opts;

  if (typeof Worker !== 'function') {
    const startCancelCheck = () => performance.now();
    return hashBlobDetailed(blob, { signal, ...rest }).catch(err => {
      if (signal.aborted && err && typeof err === 'object') {
        err.cancelLatencyMs = err.cancelLatencyMs ?? 0;
      }
      throw err;
    });
  }

  return new Promise((resolve, reject) => {
    let w = null;
    let done = false;
    let abortAt = null;
    const finish = (err, res) => {
      if (done) return;
      done = true;
      signal.removeEventListener('abort', onAbort);
      if (w) {
        try { w.terminate(); } catch {}
        w = null;
      }
      if (err) {
        if (abortAt !== null && typeof err === 'object') {
          err.cancelLatencyMs = Math.max(0, performance.now() - abortAt);
        }
        reject(err);
      } else {
        resolve(res);
      }
    };
    const onAbort = () => {
      abortAt = performance.now();
      finish(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };

    try {
      signal.throwIfAborted();
      signal.addEventListener('abort', onAbort, { once: true });
      w = new Worker(workerUrl, { type: 'module' });
      w.onmessage = ({ data }) => {
        if (data?.ok) finish(null, data.result);
        else finish(Error(data?.error ?? 'sha256-worker-error'));
      };
      w.onerror = () => finish(Error('sha256-worker-crashed'));
      w.postMessage({ blob, opts: rest });
    } catch (e) {
      finish(e);
    }
  });
}
