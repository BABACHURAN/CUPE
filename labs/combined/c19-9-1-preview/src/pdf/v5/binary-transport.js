// Binary image transport for QPDF JSON v2 (C19.5).
// Replaces Base64 inline stream payloads (~33% expansion + string allocations)
// with QPDF JSON v2 "datafile" references pointing to bounded binary files.

export function sanitizeDatafileName(objectId, index = 0) {
  const num = /^obj:([1-9][0-9]*)\s+0\s+R$/.exec(objectId)?.[1] ?? String(index);
  return `img_${num}_${index}.bin`;
}

/**
 * Builds a compact QPDF JSON v2 patch string using "datafile" references
 * plus a map of binary payloads { [filename]: Uint8Array } for /df/<filename>.
 */
export function buildBinaryPatch({ header, entries = {}, repoints = {}, dfDir = '/df' } = {}) {
  if (!header?.pdfversion) throw Error('missing-pdf-header');
  const objects = {};
  const datafiles = {};
  let totalDataBytes = 0;
  let idx = 0;

  for (const [id, entry] of Object.entries(entries)) {
    if (!entry?.bytes || !entry?.dict) throw Error('invalid-binary-entry:' + id);
    const bytes = entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes);
    const filename = sanitizeDatafileName(id, idx++);
    datafiles[filename] = bytes;
    totalDataBytes += bytes.byteLength;
    objects[id] = {
      stream: {
        dict: entry.dict,
        datafile: `${dfDir}/${filename}`,
      },
    };
  }

  for (const [id, full] of Object.entries(repoints)) {
    objects[id] = full;
  }

  const patchObj = {
    qpdf: [
      { jsonversion: 2, pdfversion: header.pdfversion },
      objects,
    ],
  };
  const patchJson = JSON.stringify(patchObj);
  return {
    patchJson,
    datafiles,
    totalDataBytes,
    jsonBytes: patchJson.length,
    entriesCount: Object.keys(objects).length,
  };
}

/**
 * Extracts binary image streams from an open QPDF instance using
 * --json-output=2 --json-stream-data=file (zero Base64).
 */
export function extractBinaryStreams(q, { inputPath = '/source/in.pdf', objectIds = [], prefix = '/ex/s' } = {}) {
  if (!Array.isArray(objectIds) || objectIds.length < 1) throw Error('empty-object-ids');
  const dir = prefix.slice(0, prefix.lastIndexOf('/')) || '/ex';
  const jsonOut = `${dir}/meta.json`;
  const createdFiles = [jsonOut];
  let createdDir = false;

  try {
    try {
      q.FS.mkdir(dir);
      createdDir = true;
    } catch {}

    const args = [
      '--json-output=2',
      '--json-stream-data=file',
      `--json-stream-prefix=${prefix}`,
      '--decode-level=none',
      ...objectIds.map((id) => '--json-object=' + id.split(' ')[0].slice(4)),
      inputPath,
      jsonOut,
    ];
    let code = 0;
    try {
      const r = q.callMain(args);
      if (typeof r === 'number') code = r;
    } catch (e) {
      code = typeof e?.status === 'number' ? e.status : 1;
    }
    if (code !== 0) throw Error('qpdf-extract-exit-' + code);

    const meta = JSON.parse(new TextDecoder().decode(q.FS.readFile(jsonOut)));
    const header = meta?.qpdf?.[0] ?? null;
    const objs = meta?.qpdf?.[1] ?? {};
    const streams = {};

    for (const id of objectIds) {
      const s = objs[id]?.stream;
      if (!s?.datafile) continue;
      createdFiles.push(s.datafile);
      const raw = q.FS.readFile(s.datafile);
      streams[id] = {
        dict: s.dict,
        bytes: raw.slice(), // independent copy before FS cleanup
      };
    }

    return { header, streams };
  } finally {
    for (const f of createdFiles) {
      try { q.FS.unlink(f); } catch {}
    }
    if (createdDir) {
      try { q.FS.rmdir(dir); } catch {}
    }
  }
}

/**
 * Applies a binary datafile patch to an open QPDF instance and returns the output PDF bytes.
 */
export function applyBinaryPatch(q, { inputPath = '/source/in.pdf', outputPath = '/out.pdf', patchJson, datafiles, dfDir = '/df' } = {}) {
  const createdFiles = [`${dfDir}/patch.json`, outputPath];
  let createdDir = false;

  try {
    try {
      q.FS.mkdir(dfDir);
      createdDir = true;
    } catch {}

    for (const [name, bytes] of Object.entries(datafiles ?? {})) {
      if (!/^[a-zA-Z0-9._-]+$/.test(name)) throw Error('invalid-datafile-name');
      const p = `${dfDir}/${name}`;
      q.FS.writeFile(p, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      createdFiles.push(p);
    }

    const patchPath = `${dfDir}/patch.json`;
    q.FS.writeFile(patchPath, new TextEncoder().encode(patchJson));

    const args = [
      `--update-from-json=${patchPath}`,
      '--min-version=1.4',
      '--stream-data=preserve',
      '--object-streams=generate',
      inputPath,
      outputPath,
    ];
    let code = 0;
    try {
      const r = q.callMain(args);
      if (typeof r === 'number') code = r;
    } catch (e) {
      code = typeof e?.status === 'number' ? e.status : 1;
    }
    if (code !== 0) throw Error('qpdf-patch-exit-' + code);

    return q.FS.readFile(outputPath).slice();
  } finally {
    for (const f of createdFiles) {
      try { q.FS.unlink(f); } catch {}
    }
    if (createdDir) {
      try { q.FS.rmdir(dfDir); } catch {}
    }
  }
}
