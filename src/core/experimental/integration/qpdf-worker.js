// CUPE C19.4 — Persistent QPDF Worker with WebAssembly.Module caching,
// source Blob caching, WORKERFS-first transport, and clean FS teardown.
// Speaks createWorkerPool protocol: request {id, payload}, reply {id, ok, value|error}.

let jsLoaded = false;
let jsBlobUrl = null;
let wasmBlobUrl = null;
let compiledWasmModule = null;
let cachedInstance = null;
let jobsOnInstance = 0;
let recycles = 0;
const sourceCache = new Map(); // sourceId -> Blob (bounded to 4 entries)

function cacheSource(sourceId, blob) {
  if (!sourceId || !(blob instanceof Blob)) return;
  if (sourceCache.has(sourceId)) sourceCache.delete(sourceId);
  else if (sourceCache.size >= 4) {
    sourceCache.delete(sourceCache.keys().next().value);
  }
  sourceCache.set(sourceId, blob);
}

async function instantiateWithCache(wasmModule, locateFile) {
  if (!wasmModule) return Module({ locateFile });
  const origInst = WebAssembly.instantiate;
  const origStream = WebAssembly.instantiateStreaming;
  WebAssembly.instantiate = async (_buf, importObject) => {
    const instance = await origInst(wasmModule, importObject);
    return { instance, module: wasmModule };
  };
  if (typeof origStream === 'function') {
    WebAssembly.instantiateStreaming = async (_resp, importObject) => {
      const instance = await origInst(wasmModule, importObject);
      return { instance, module: wasmModule };
    };
  }
  try {
    return await Module({ locateFile });
  } finally {
    WebAssembly.instantiate = origInst;
    if (typeof origStream === 'function') WebAssembly.instantiateStreaming = origStream;
  }
}

function cleanupPaths(q, paths, mountDir) {
  for (const p of paths) {
    try { q.FS.unlink(p); } catch {}
  }
  if (mountDir) {
    try { q.FS.unmount(mountDir); } catch {}
    try { q.FS.rmdir(mountDir); } catch {}
  }
}

self.onmessage = async ({ data }) => {
  const id = data?.id;
  const m = data?.payload ?? data;
  const start = performance.now();
  const lines = [];
  let logBytes = 0;
  const log = (...s) => {
    const t = s.map(String).join(' ');
    logBytes += t.length;
    if (logBytes <= 4096) lines.push(t);
  };

  try {
    console.log = console.error = log;
    if (!jsLoaded) {
      if (!m.js || !m.wasm) throw Error('missing-qpdf-assets');
      jsBlobUrl = URL.createObjectURL(new Blob([m.js], { type: 'text/javascript' }));
      importScripts(jsBlobUrl);
      if (typeof Module !== 'function') throw Error('qpdf-module');
      wasmBlobUrl = URL.createObjectURL(new Blob([m.wasm], { type: 'application/wasm' }));
      compiledWasmModule = await WebAssembly.compile(m.wasm);
      jsLoaded = true;
    }

    if (m.phase === 'warmup') {
      self.postMessage({ id, ok: true, value: { warmed: true, elapsedMs: performance.now() - start } });
      return;
    }

    if (m.cacheSource===true && m.sourceId && m.input instanceof Blob) cacheSource(m.sourceId, m.input);
    const inputBlob = (m.input instanceof Blob ? m.input : null) ?? (m.sourceId ? sourceCache.get(m.sourceId) : null);
    if (!(inputBlob instanceof Blob) || !inputBlob.size || inputBlob.size > 48 * 1048576) {
      throw Error('workerfs-input-budget-or-unavailable');
    }

    const mode = m.lifecycleMode ?? 'persistent-cached';
    const recycleAfterJobs = m.recycleAfterJobs ?? 16;
    const recycleMaxHeapBytes = m.recycleMaxHeapBytes ?? 96 * 1048576;

    const init0 = performance.now();
    let q = null;
    let reusedInstance = false;
    if (mode === 'persistent-reused' && cachedInstance) {
      const heapBytes = cachedInstance.HEAPU8?.buffer?.byteLength ?? 0;
      if (jobsOnInstance >= recycleAfterJobs || heapBytes > recycleMaxHeapBytes) {
        cachedInstance = null;
        jobsOnInstance = 0;
        recycles++;
      } else {
        q = cachedInstance;
        reusedInstance = true;
      }
    }
    if (!q) {
      const locateFile = (path) => {
        if (path !== 'qpdf.wasm') throw Error('unexpected-engine-asset');
        return wasmBlobUrl;
      };
      q = await instantiateWithCache(mode === 'warm-uncached' ? null : compiledWasmModule, locateFile);
      if (mode === 'persistent-reused') {
        cachedInstance = q;
        jobsOnInstance = 0;
      }
    }
    const initMs = performance.now() - init0;

    if (!q.WORKERFS) throw Error('workerfs-unavailable');
    // Prefer WORKERFS to avoid full-document MEMFS copies; allow explicit override for benchmarking.
    const useWorkerFs = m.preferWorkerFs !== false && inputBlob.size > (m.memfsCapBytes ?? 0);
    const sourceTransport = useWorkerFs ? 'workerfs-blob' : 'memfs-buffer';
    const createdFiles = [];
    const createdDirs = [];
    let mountDir = null, dataMount = null;

    try {
      try { q.FS.mkdir('/source'); } catch {}
      mountDir = '/source';
      if (sourceTransport === 'memfs-buffer') {
        q.FS.writeFile('/source/in.pdf', new Uint8Array(await inputBlob.arrayBuffer()));
        createdFiles.push('/source/in.pdf');
        mountDir = null;
      } else {
        q.FS.mount(q.WORKERFS, { blobs: [{ name: 'in.pdf', data: inputBlob }] }, '/source');
      }

      let args, out;
      if (m.phase === 'inspect') {
        args = ['--json', '--json-stream-data=none', '/source/in.pdf', '/info.json'];
        out = '/info.json';
      } else if (m.phase === 'compress') {
        args = ['--compress-streams=y', '--decode-level=generalized', '--recompress-flate', '--compression-level=9', '--object-streams=generate', '/source/in.pdf', '/out.pdf'];
        out = '/out.pdf';
      } else if (m.phase === 'extract') {
        const ids = m.objectIds ?? [m.objectId];
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 16 || new Set(ids).size !== ids.length || ids.some(x => typeof x !== 'string' || !/^obj:[1-9][0-9]* 0 R$/.test(x))) {
          throw Error('object-id');
        }
        args = ['--json-output=2', '--json-stream-data=inline', '--decode-level=none', ...ids.map(x => '--json-object=' + x.split(' ')[0].slice(4)), '/source/in.pdf', '/info.json'];
        out = '/info.json';
      } else if (m.phase === 'extract-binary') {
        const ids = m.objectIds ?? [m.objectId];
        if (!Array.isArray(ids) || ids.length < 1 || ids.length > 32 || new Set(ids).size !== ids.length || ids.some(x => typeof x !== 'string' || !/^obj:[1-9][0-9]* 0 R$/.test(x))) {
          throw Error('object-id');
        }
        try { q.FS.mkdir('/ex'); createdDirs.push('/ex'); } catch {}
        args = ['--json-output=2', '--json-stream-data=file', '--json-stream-prefix=/ex/s', '--decode-level=none', ...ids.map(x => '--json-object=' + x.split(' ')[0].slice(4)), '/source/in.pdf', '/ex/meta.json'];
        out = '/ex/meta.json';
      } else if (m.phase === 'patch') {
        if (typeof m.patch !== 'string' || m.patch.length > 28 * 1048576) throw Error('patch-budget');
        q.FS.writeFile('/patch.json', new TextEncoder().encode(m.patch));
        createdFiles.push('/patch.json');
        args = ['--update-from-json=/patch.json', '--min-version=1.4', '--stream-data=preserve', '--object-streams=generate', '/source/in.pdf', '/out.pdf'];
        out = '/out.pdf';
      } else if (m.phase === 'patch-binary') {
        // C19.5: binary datafile transport — patchJson + binary files map { filename: Uint8Array }
        if (typeof m.patchJson !== 'string' || m.patchJson.length > 8 * 1048576) throw Error('patch-budget');
        try { q.FS.mkdir('/df'); createdDirs.push('/df'); } catch {}
        if (Array.isArray(m.datafileBlobs)) {
          if(m.datafileBlobs.length>4096||m.datafileBlobs.some(x=>!/^img_[0-9]+\.bin$/.test(x.name)||!(x.data instanceof Blob))||m.datafileBlobs.reduce((n,x)=>n+x.data.size,0)>Math.min(inputBlob.size,28*1048576))throw Error('binary-patch-budget');
          q.FS.mount(q.WORKERFS,{blobs:m.datafileBlobs},'/df');dataMount='/df';
        } else if (m.datafiles && typeof m.datafiles === 'object') {
          for (const [name, bytes] of Object.entries(m.datafiles)) {
            if (!/^[a-zA-Z0-9._-]+$/.test(name)) throw Error('invalid-datafile-name');
            const p = '/df/' + name;
            q.FS.writeFile(p, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
            createdFiles.push(p);
          }
        }
        q.FS.writeFile('/patch.json', new TextEncoder().encode(m.patchJson));
        createdFiles.push('/patch.json');
        args = ['--update-from-json=/patch.json', '--min-version=1.4', '--stream-data=preserve', '--object-streams=generate', '/source/in.pdf', '/out.pdf'];
        out = '/out.pdf';
      } else if (m.phase === 'patch-opfs') {
        if (!self.navigator?.storage?.getDirectory) throw Error('patch-opfs-unavailable');
        let patchBytes;
        try {
          const root = await self.navigator.storage.getDirectory();
          const dir = await root.getDirectoryHandle('cupe-v5107-staging').then(d => d.getDirectoryHandle(m.runId));
          const fh = await dir.getFileHandle(m.patchName);
          const f = await fh.getFile();
          patchBytes = await f.arrayBuffer();
        } catch {
          throw Error('patch-opfs-unavailable');
        }
        if (!patchBytes || patchBytes.byteLength > 28 * 1048576) throw Error('patch-budget');
        q.FS.writeFile('/patch.json', new Uint8Array(patchBytes));
        createdFiles.push('/patch.json');
        args = ['--update-from-json=/patch.json', '--min-version=1.4', '--stream-data=preserve', '--object-streams=generate', '/source/in.pdf', '/out.pdf'];
        out = '/out.pdf';
      } else if (m.phase === 'check') {
        args = ['--check', '/source/in.pdf'];
      } else {
        throw Error('invalid-phase');
      }

      if (out) createdFiles.push(out);
      let code = 0;
      try {
        const r = q.callMain(args);
        if (typeof r === 'number') code = r;
      } catch (e) {
        code = typeof e?.status === 'number' ? e.status : 1;
      }
      if (code !== 0) {
        if (mode === 'persistent-reused') {
          cachedInstance = null;
          jobsOnInstance = 0;
          recycles++;
        }
        throw Error('qpdf-exit-' + code);
      }

      let result = null;
      const transfers = [];
      if (m.phase === 'extract-binary') {
        if(q.FS.stat(out).size>4*1048576)throw Error('binary-metadata-budget');
        const metaBytes = q.FS.readFile(out);
        const meta = JSON.parse(new TextDecoder().decode(metaBytes));
        const header = meta?.qpdf?.[0] ?? null;
        const objs = meta?.qpdf?.[1] ?? {};
        const streams = {};let extractedBytes=0;
        for (const [objId, objVal] of Object.entries(objs)) {
          const s = objVal?.stream;
          if (!s?.datafile) continue;
          createdFiles.push(s.datafile);
          const n=q.FS.stat(s.datafile).size;extractedBytes+=n;if(n>8*1048576||extractedBytes>12*1048576)throw Error('binary-extraction-budget');
          const raw = q.FS.readFile(s.datafile);
          const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
          streams[objId] = { dict: s.dict, bytes: buf };
          transfers.push(buf);
        }
        result = { header, streams };
      } else if (out) {
        const limit = m.phase === 'inspect' ? (inputBlob.size > 16 * 1048576 ? 12 : 4) * 1048576 : m.phase === 'extract' ? 12 * 1048576 : inputBlob.size;
        const n = q.FS.stat(out).size;
        if (n < 1 || n > limit) throw Error(m.phase === 'inspect' ? 'inspection-budget:' + n : 'result-budget:' + n);
        const bytes = q.FS.readFile(out);
        result = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        transfers.push(result);
      }

      if (mode === 'persistent-reused') jobsOnInstance++;
      const wasmLinearBytes = q.HEAPU8?.buffer?.byteLength ?? null;
      const metrics = {
        sourceTransport,
        sourceBytes: inputBlob.size,
        elapsedMs: performance.now() - start,
        initMs,
        reusedInstance,
        recycles,
        wasmLinearBytes,
        workerHeapBytes: performance.memory?.usedJSHeapSize ?? null,
      };
      const value = { result, metrics };
      self.postMessage(id !== undefined ? { id, ok: true, value } : { ok: true, ...value }, transfers);
    } finally {
      if(dataMount){try{q.FS.unmount(dataMount);}catch{}}
      cleanupPaths(q, createdFiles, mountDir);
      for (const d of createdDirs) {
        try { q.FS.rmdir(d); } catch {}
      }
      if (!mountDir) {
        try { q.FS.rmdir('/source'); } catch {}
      }
    }
  } catch (e) {
    const errMsg = String(e?.message ?? e).slice(0, 180);
    self.postMessage(id !== undefined ? { id, ok: false, error: errMsg } : { ok: false, error: errMsg });
  }
};
