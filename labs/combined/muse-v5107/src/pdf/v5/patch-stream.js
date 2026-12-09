// V5.10.2 — Streaming patch-JSON writer.
// A patch JSON for N large images is N * ~4/3 * encodedBytes; holding it as
// one JS string (JSON.stringify) is what forced the 7 MiB cap. This writer
// emits the JSON incrementally through a sink, so peak memory stays bounded
// by one image's base64, not by the whole patch. Sink interface:
//   { write(chunk: string) => void|Promise<void> }
// Node passes a fs.WriteStream wrapper; a browser passes a WritableStream
// writer; tests pass an in-memory accumulator. No I/O imports here.
export class PatchJsonWriter {
  constructor(sink) {
    if (!sink || typeof sink.write !== 'function') throw Error('patch-sink');
    this.sink = sink; this.bytes = 0; this.entries = 0; this.started = false;
  }
  async _w(s) { this.bytes += (typeof Buffer !== 'undefined' ? Buffer.byteLength(s, 'utf8') : new TextEncoder().encode(s).length); await this.sink.write(s); }
  async start(header) {
    if (this.started) throw Error('patch-restart');
    this.started = true;
    await this._w('{"qpdf":[' + JSON.stringify(header) + ',{');
  }
  // Stream-object replacement: dict + base64 data. `base64` may be one
  // string (bounded per image) — callers with huge streams should use
  // writeStreamEntryChunked instead.
  async writeStreamEntry(id, dict, base64) {
    if (!this.started) throw Error('patch-not-started');
    const sep = this.entries++ ? ',' : '';
    await this._w(sep + JSON.stringify(id) + ':{' + '"stream":{' + '"dict":' + JSON.stringify(dict) + ',"data":' + JSON.stringify(base64) + '}}');
  }
  // Chunked variant: base64 arrives as an iterable of bounded chunks, so
  // even a single huge stream never needs its full base64 string in RAM.
  async writeStreamEntryChunked(id, dict, base64Chunks) {
    if (!this.started) throw Error('patch-not-started');
    const sep = this.entries++ ? ',' : '';
    await this._w(sep + JSON.stringify(id) + ':{' + '"stream":{' + '"dict":' + JSON.stringify(dict) + ',"data":"');
    for (const chunk of base64Chunks) await this._w(chunk);
    await this._w('"}}');
  }
  // Non-stream object replacement (e.g. a page dict for dedup aliasing):
  // QPDF JSON input requires exactly one of "value" or "stream".
  async writeValueEntry(id, dict) {
    if (!this.started) throw Error('patch-not-started');
    const sep = this.entries++ ? ',' : '';
    await this._w(sep + JSON.stringify(id) + ':{' + '"value":' + JSON.stringify(dict) + '}');
  }
  async end() {
    if (!this.started) throw Error('patch-not-started');
    await this._w('}]}');
    this.started = false;
    return { bytes: this.bytes, entries: this.entries };
  }
}

// Base64-encode a Uint8Array in bounded chunks (Node Buffer fast path;
// chunked btoa fallback keeps browsers off one giant string too).
export function* base64Chunks(bytes, chunkBytes = 3 * 16384) {
  if (typeof Buffer !== 'undefined') {
    for (let at = 0; at < bytes.length; at += chunkBytes) {
      yield Buffer.from(bytes.subarray(at, Math.min(bytes.length, at + chunkBytes))).toString('base64');
    }
    return;
  }
  let s = '';
  for (let i = 0; i < bytes.length; i += chunkBytes) {
    let part = '';
    for (let j = i; j < Math.min(bytes.length, i + chunkBytes); j++) part += String.fromCharCode(bytes[j]);
    s += btoa(part);
    yield s; s = '';
  }
}
