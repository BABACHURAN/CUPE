// Dedicated SHA-256 worker for off-main-thread hashing with immediate termination on abort.
import { hashBlobDetailed } from './blob-sha256.js';

self.onmessage = async ({ data }) => {
  try {
    const result = await hashBlobDetailed(data.blob, data.opts ?? {});
    self.postMessage({ ok: true, result });
  } catch (e) {
    self.postMessage({ ok: false, error: String(e?.message ?? e).slice(0, 180) });
  }
};
