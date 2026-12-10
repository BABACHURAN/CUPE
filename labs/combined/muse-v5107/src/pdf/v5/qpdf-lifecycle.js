// QPDF WASM lifecycle manager & inspection cache (C19.4).
// Supports:
//  - 'cold': fresh Module() + uncached WASM compile every job (baseline)
//  - 'warm-uncached': persistent context, fresh Module() without WebAssembly.Module cache
//  - 'persistent-cached': persistent context, cached WebAssembly.Module, fresh Module() per job
//  - 'persistent-reused': persistent context, reused Module() across callMain with FS cleanup & recycling thresholds

export const QPDF_MODES = Object.freeze(['cold', 'warm-uncached', 'persistent-cached', 'persistent-reused']);

/**
 * Instantiates Emscripten Module() using a pre-compiled WebAssembly.Module when provided,
 * without requiring upstream -sMODULARIZE instantiateWasm/wasmBinary flags.
 */
export async function instantiateQpdfModule(createModule, { locateFile, wasmModule = null, print = () => {}, printErr = () => {} } = {}) {
  if (typeof createModule !== 'function') throw Error('qpdf-module');
  if (!wasmModule) {
    return createModule({ locateFile, print, printErr });
  }
  const origInstantiate = WebAssembly.instantiate;
  const origStreaming = WebAssembly.instantiateStreaming;
  WebAssembly.instantiate = async (_bufOrMod, importObject) => {
    const instance = await origInstantiate(wasmModule, importObject);
    return { instance, module: wasmModule };
  };
  if (typeof origStreaming === 'function') {
    WebAssembly.instantiateStreaming = async (_resp, importObject) => {
      const instance = await origInstantiate(wasmModule, importObject);
      return { instance, module: wasmModule };
    };
  }
  try {
    return await createModule({ locateFile, print, printErr });
  } finally {
    WebAssembly.instantiate = origInstantiate;
    if (typeof origStreaming === 'function') WebAssembly.instantiateStreaming = origStreaming;
  }
}

/**
 * Manages QPDF WASM instance lifecycle, FS cleanup, memory growth tracking, and recycling.
 */
export function createQpdfRunner({
  createModule,
  locateFile,
  wasmBytes = null,
  mode = 'persistent-cached',
  recycleAfterJobs = 16,
  recycleMaxHeapBytes = 96 * 1048576,
} = {}) {
  if (!QPDF_MODES.includes(mode)) throw Error('invalid-qpdf-mode:' + mode);
  let compiledModule = null;
  let cachedInstance = null;
  let jobsOnInstance = 0;
  let totalJobs = 0;
  let recycles = 0;

  async function ensureCompiled() {
    if (mode === 'cold' || mode === 'warm-uncached') return null;
    if (!compiledModule && wasmBytes) {
      compiledModule = await WebAssembly.compile(wasmBytes);
    }
    return compiledModule;
  }

  async function acquireInstance() {
    const t0 = performance.now();
    const wasmModule = await ensureCompiled();
    if (mode === 'persistent-reused' && cachedInstance) {
      const heapBytes = cachedInstance.HEAPU8?.buffer?.byteLength ?? 0;
      if (jobsOnInstance >= recycleAfterJobs || heapBytes > recycleMaxHeapBytes) {
        cachedInstance = null;
        jobsOnInstance = 0;
        recycles++;
      } else {
        return { q: cachedInstance, initMs: performance.now() - t0, reused: true };
      }
    }
    const q = await instantiateQpdfModule(createModule, { locateFile, wasmModule });
    if (mode === 'persistent-reused') {
      cachedInstance = q;
      jobsOnInstance = 0;
    }
    return { q, initMs: performance.now() - t0, reused: false };
  }

  function safeCleanupFs(q, paths, mountDir) {
    for (const p of paths) {
      try {
        q.FS.unlink(p);
      } catch {}
    }
    if (mountDir) {
      try {
        q.FS.unmount(mountDir);
      } catch {}
      try {
        q.FS.rmdir(mountDir);
      } catch {}
    }
  }

  return {
    mode,
    async run(fn) {
      const { q, initMs, reused } = await acquireInstance();
      const tExec0 = performance.now();
      let failed = false;
      try {
        const res = await fn(q);
        return {
          value: res,
          metrics: {
            mode,
            initMs,
            execMs: performance.now() - tExec0,
            reusedInstance: reused,
            wasmLinearBytes: q.HEAPU8?.buffer?.byteLength ?? null,
            recycles,
            totalJobs: ++totalJobs,
          },
        };
      } catch (e) {
        failed = true;
        throw e;
      } finally {
        if (mode === 'persistent-reused') {
          if (failed) {
            // Never reuse a WASM instance after an unexpected JS/WASM trap or error.
            cachedInstance = null;
            jobsOnInstance = 0;
            recycles++;
          } else {
            jobsOnInstance++;
          }
        }
      }
    },
    safeCleanupFs,
    stats() {
      return {
        mode,
        totalJobs,
        recycles,
        jobsOnInstance,
        hasCompiledModule: !!compiledModule,
        hasCachedInstance: !!cachedInstance,
        cachedHeapBytes: cachedInstance?.HEAPU8?.buffer?.byteLength ?? null,
      };
    },
    reset() {
      cachedInstance = null;
      compiledModule = null;
      jobsOnInstance = 0;
      recycles = 0;
    },
  };
}

/**
 * Bounded inspection-result cache keyed by source identifier (e.g., SHA-256 or object tag).
 */
export function createInspectionCache(maxEntries = 16) {
  const map = new Map();
  return {
    get(key) {
      if (!key) return null;
      const hit = map.get(key);
      if (!hit) return null;
      // Refresh LRU order
      map.delete(key);
      map.set(key, hit);
      return hit;
    },
    set(key, value) {
      if (!key) return;
      if (map.has(key)) map.delete(key);
      else if (map.size >= maxEntries) {
        const oldest = map.keys().next().value;
        map.delete(oldest);
      }
      map.set(key, value);
    },
    clear() {
      map.clear();
    },
    get size() {
      return map.size;
    },
  };
}
