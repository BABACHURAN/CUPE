export function createRuntime({ budgetBytes = 64 * 1024 * 1024 } = {}) {
  if (!Number.isSafeInteger(budgetBytes) || budgetBytes < 1) throw new RangeError("Invalid budget");
  let active = false;
  return {
    async run(task, { signal = new AbortController().signal, onProgress = () => {} } = {}) {
      if (active) throw new Error("Another job is active");
      signal.throwIfAborted();
      active = true;
      let used = 0, peak = 0, closed = false;
      const leases = new Set();
      const reserve = bytes => {
        signal.throwIfAborted();
        if (closed) throw new Error("Job closed");
        if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > budgetBytes - used) throw new RangeError("Memory budget exceeded");
        used += bytes;
        peak = Math.max(peak, used);
        const release = () => { if (leases.delete(release)) used -= bytes; };
        leases.add(release);
        return release;
      };
      try {
        const output = await task({ signal, reserve, reportProgress(value) {
          if (closed) throw new Error("Job closed");
          signal.throwIfAborted();
          if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError("Invalid progress");
          onProgress(value);
        } });
        signal.throwIfAborted();
        return { output, peakTrackedBytes: peak };
      } finally {
        closed = true;
        for (const release of leases) release();
        active = false;
      }
    }
  };
}
