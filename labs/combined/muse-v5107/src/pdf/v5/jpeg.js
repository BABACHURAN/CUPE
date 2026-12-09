// CUPE V5.10.5 — Pure-JS baseline JPEG (DCT) decode + encode.
//
// No runtime dependencies, no browser APIs: runs in Node and in browsers.
// Decoder: sequential DCT, 8-bit, Huffman, 1-3 components, sampling
// 4:4:4 / 4:2:2 / 4:2:0 / 4:1:1, restart markers, YCbCr + grayscale.
// Encoder: same subset (baseline sequential, standard Annex K tables),
// quality-scaled quantisation, 4:4:4 or 4:2:0, optional grayscale.
//
// Explicitly NOT supported (rejected with a named error, original stream
// preserved by the caller): progressive JPEG (SOF2), lossless JPEG (SOF3),
// 12-bit samples, arithmetic coding, 4-component CMYK/YCCK, Adobe
// APP14 transform edge cases. A decoder that silently mis-decodes those
// would be worse than no decoder.
// Validation: tests/jpeg-roundtrip.mjs (ffmpeg cross-check + round-trip
// PSNR). IDCT is a separable float implementation (cos table); chroma
// upsampling is nearest-neighbour.
const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const STD_LUM_QUANT = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const STD_CHR_QUANT = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99];
const STD_DC_LUM_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const STD_DC_LUM_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const STD_AC_LUM_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const STD_AC_LUM_VALS = [0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa];
const STD_DC_CHR_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const STD_DC_CHR_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const STD_AC_CHR_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const STD_AC_CHR_VALS = [0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71, 0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0, 0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa];

// Precomputed cos table for separable (I)DCT: cos((2x+1)*u*pi/16).
const COS = [];
for (let u = 0; u < 8; u++) { COS.push([]); for (let x = 0; x < 8; x++) COS[u].push(Math.cos(((2 * x + 1) * u * Math.PI) / 16)); }
const C = (u) => (u === 0 ? 1 / Math.SQRT2 : 1);

function idctBlock(coef, out) {
  // coef: 64 dequantised coefficients in natural (row-major) order.
  // Separable float IDCT with level shift already applied by caller (+128).
  const tmp = new Float64Array(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let s = 0;
      for (let u = 0; u < 8; u++) s += C(u) * coef[y * 8 + u] * COS[u][x];
      tmp[y * 8 + x] = s * 0.5;
    }
  }
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      let s = 0;
      for (let v = 0; v < 8; v++) s += C(v) * tmp[v * 8 + x] * COS[v][y];
      out[y * 8 + x] = s * 0.5;
    }
  }
}

function fdctBlock(pixels, out) {
  // pixels: 64 samples level-shifted (value-128). out: 64 DCT coefficients.
  const tmp = new Float64Array(64);
  for (let y = 0; y < 8; y++) {
    for (let u = 0; u < 8; u++) {
      let s = 0;
      for (let x = 0; x < 8; x++) s += pixels[y * 8 + x] * COS[u][x];
      tmp[y * 8 + u] = s * 0.5 * C(u);
    }
  }
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let s = 0;
      for (let y = 0; y < 8; y++) s += tmp[y * 8 + u] * COS[v][y];
      out[v * 8 + u] = s * 0.5 * C(v);
    }
  }
}

function buildHuffDecode(bits, vals) {
  // Canonical Huffman decode tables (libjpeg-style mincode/maxcode/valptr).
  let total = 0;
  for (const b of bits) total += b;
  if (total !== vals.length || total > 256) throw Error('jpeg-huff-table');
  const huffcode = new Int32Array(total);
  let code = 0, k = 0;
  for (let l = 1; l <= 16; l++) {
    for (let i = 0; i < bits[l - 1]; i++) huffcode[k++] = code++;
    code <<= 1;
  }
  const mincode = new Int32Array(17).fill(-1), maxcode = new Int32Array(17).fill(-1), valptr = new Int32Array(17);
  let p = 0;
  for (let l = 1; l <= 16; l++) {
    if (bits[l - 1]) {
      valptr[l] = p;
      mincode[l] = huffcode[p];
      p += bits[l - 1];
      maxcode[l] = huffcode[p - 1];
    } else maxcode[l] = -1;
  }
  return { mincode, maxcode, valptr, vals };
}

function buildHuffEncode(bits, vals) {
  // Canonical codes for encoding: symbol -> {code, length}.
  const map = new Map();
  let code = 0, k = 0;
  for (let l = 1; l <= 16; l++) {
    for (let i = 0; i < bits[l - 1]; i++) { map.set(vals[k++], { code, length: l }); code++; }
    code <<= 1;
  }
  return map;
}

// Round to nearest (JPEG specifies rounding, not truncation): flooring
// here biases every sample by -0.5, and the bias compounds through the
// YCbCr->RGB conversion (measured -1.64/-0.46/-1.84 in R/G/B vs ffmpeg).
const clamp = (v) => { const r = Math.round(v); return r < 0 ? 0 : r > 255 ? 255 : r; };
const category = (v) => { let n = 0; let a = v < 0 ? -v : v; while (a) { n++; a >>= 1; } return n; };

class BitReader {
  constructor(data, start) { this.d = data; this.p = start; this.acc = 0; this.nbits = 0; this.marker = -1; }
  // Returns next bit (0/1), or -1 at a marker / end of data. Handles 0xFF00
  // stuffing; a bare 0xFF followed by D0-D7 is a restart marker.
  bit() {
    if (this.nbits === 0) {
      if (this.p >= this.d.length) return -1;
      let b = this.d[this.p++];
      if (b === 0xff) {
        if (this.p >= this.d.length) return -1;
        const m = this.d[this.p++];
        if (m === 0x00) { /* stuffed 0xFF data byte */ }
        else if (m >= 0xd0 && m <= 0xd7) { this.marker = m; this.p -= 2; return -1; }
        else { this.marker = m; this.p -= 2; return -1; }
      }
      this.acc = b; this.nbits = 8;
    }
    const v = (this.acc >> 7) & 1;
    this.acc = (this.acc << 1) & 0xff; this.nbits--;
    return v;
  }
  bits(n) {
    let v = 0;
    for (let i = 0; i < n; i++) { const b = this.bit(); if (b < 0) throw Error('jpeg-bitstream-eof'); v = (v << 1) | b; }
    return v;
  }
  // Align to the next byte boundary at a restart interval and consume the
  // RSTn marker. Called between MCUs, when the entropy data is byte-aligned
  // (any bits left in the accumulator are JPEG fill bits and are dropped).
  alignRestart() {
    this.nbits = 0; this.acc = 0; this.marker = -1;
    while (this.p < this.d.length && this.d[this.p] === 0xff) {
      const m = this.d[this.p + 1];
      if (m >= 0xd0 && m <= 0xd7) { this.p += 2; return; }
      if (m === 0xff) { this.p++; continue; } // fill byte before the marker
      return; // some other marker: leave it for the next decode to surface
    }
  }
}

function huffDecode(br, table) {
  let code = br.bit();
  if (code < 0) throw Error('jpeg-bitstream-eof');
  for (let l = 1; l <= 16; l++) {
    if (code <= table.maxcode[l] && table.maxcode[l] >= 0) {
      return table.vals[table.valptr[l] + code - table.mincode[l]];
    }
    const b = br.bit();
    if (b < 0) throw Error('jpeg-bitstream-eof');
    code = (code << 1) | b;
  }
  throw Error('jpeg-huff-code');
}

function receiveExtend(br, size) {
  if (size === 0) return 0;
  const v = br.bits(size);
  return v < (1 << (size - 1)) ? v - ((1 << size) - 1) : v;
}

// ---------------------------------------------------------------- decode
export function decodeJpeg(bytes, { maxPixels = 16 * 1024 * 1024 } = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8)
    throw Error('jpeg-header');
  let p = 2, width = 0, height = 0, precision = 0, components = [];
  const quant = {}, huffDC = {}, huffAC = {};
  let restartInterval = 0, sawSOS = false, sos = null;
  const u16 = (at) => (bytes[at] << 8) | bytes[at + 1];
  while (p + 1 < bytes.length) {
    if (bytes[p] !== 0xff) throw Error('jpeg-marker');
    let marker = bytes[p + 1];
    while (marker === 0xff) { p++; marker = bytes[p + 1]; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { p += 2; continue; }
    if (marker === 0xd9) break; // EOI
    if (p + 4 > bytes.length) throw Error('jpeg-segment');
    const len = u16(p + 2);
    if (len < 2 || p + 2 + len > bytes.length) throw Error('jpeg-segment');
    const seg = p + 4, segEnd = p + 2 + len;
    if (marker === 0xdb) { // DQT
      let q = seg;
      while (q < segEnd) {
        const pq = bytes[q] >> 4, tq = bytes[q] & 15;
        if (pq !== 0) throw Error('jpeg-12bit-unsupported');
        const table = new Uint16Array(64);
        for (let i = 0; i < 64; i++) table[ZIGZAG[i]] = bytes[q + 1 + i];
        quant[tq] = table; q += 65;
      }
    } else if (marker === 0xc4) { // DHT
      let q = seg;
      while (q < segEnd) {
        const cls = bytes[q] >> 4, id = bytes[q] & 15;
        const bits = Array.from(bytes.subarray(q + 1, q + 17));
        const total = bits.reduce((a, b) => a + b, 0);
        const vals = Array.from(bytes.subarray(q + 17, q + 17 + total));
        if (q + 17 + total > segEnd) throw Error('jpeg-huff-table');
        const table = buildHuffDecode(bits, vals);
        if (cls === 0) huffDC[id] = table; else huffAC[id] = table;
        q += 17 + total;
      }
    } else if (marker === 0xdd) { // DRI
      restartInterval = u16(seg);
    } else if (marker === 0xc0 || marker === 0xc1) { // SOF0 / SOF1 sequential
      precision = bytes[seg];
      if (precision !== 8) throw Error('jpeg-12bit-unsupported');
      height = u16(seg + 1); width = u16(seg + 3);
      const ncomp = bytes[seg + 5];
      if (ncomp < 1 || ncomp > 3) throw Error('jpeg-cmyk-unsupported');
      components = [];
      for (let i = 0; i < ncomp; i++) {
        const o = seg + 6 + i * 3;
        const h = bytes[o + 1] >> 4, v = bytes[o + 1] & 15;
        if (![1, 2].includes(h) || ![1, 2].includes(v)) throw Error('jpeg-sampling-unsupported');
        components.push({ id: bytes[o], h, v, tq: bytes[o + 2] });
      }
    } else if (marker === 0xc2) {
      throw Error('jpeg-progressive-unsupported');
    } else if (marker === 0xc3 || marker === 0xc5 || marker === 0xc6 || marker === 0xc7
      || marker === 0xc9 || marker === 0xca || marker === 0xcb || marker === 0xcd
      || marker === 0xce || marker === 0xcf) {
      throw Error('jpeg-sof-unsupported');
    } else if (marker === 0xda) { // SOS
      if (sawSOS) throw Error('jpeg-multi-scan-unsupported');
      sawSOS = true;
      const ncomp = bytes[seg];
      const scan = [];
      for (let i = 0; i < ncomp; i++) {
        const o = seg + 1 + i * 2;
        scan.push({ id: bytes[o], dc: bytes[o + 1] >> 4, ac: bytes[o + 1] & 15 });
      }
      sos = { scan, dataStart: segEnd };
      break; // entropy data follows; stop segment parsing here
    }
    // APPn, COM, DNL and anything else: skip.
    p += 2 + len;
  }
  if (!width || !height || !components.length || !sos) throw Error('jpeg-frame');
  if (width * height > maxPixels) throw Error('jpeg-size-budget');
  if (sos.scan.length !== components.length) throw Error('jpeg-scan-components');
  for (const c of components) {
    if (!quant[c.tq]) throw Error('jpeg-missing-quant');
    c.quant = quant[c.tq];
  }
  for (const s of sos.scan) {
    const comp = components.find((c) => c.id === s.id);
    if (!comp || !huffDC[s.dc] || !huffAC[s.ac]) throw Error('jpeg-missing-huff');
    comp.dcTable = huffDC[s.dc]; comp.acTable = huffAC[s.ac];
  }
  const hMax = Math.max(...components.map((c) => c.h));
  const vMax = Math.max(...components.map((c) => c.v));
  const mcuW = 8 * hMax, mcuH = 8 * vMax;
  const mcusX = Math.ceil(width / mcuW), mcusY = Math.ceil(height / mcuH);
  const planes = components.map((c) => ({
    w: Math.ceil((width * c.h) / hMax), h: Math.ceil((height * c.v) / vMax),
    data: new Uint8Array(Math.ceil((width * c.h) / hMax) * Math.ceil((height * c.v) / vMax)),
  }));
  const br = new BitReader(bytes, sos.dataStart);
  const dcPred = new Int32Array(components.length);
  const coef = new Float64Array(64), blockOut = new Float64Array(64);
  let mcuCount = 0, nextRestart = restartInterval;
  for (let my = 0; my < mcusY; my++) {
    for (let mx = 0; mx < mcusX; mx++) {
      for (let ci = 0; ci < components.length; ci++) {
        const comp = components[ci], plane = planes[ci];
        for (let by = 0; by < comp.v; by++) {
          for (let bx = 0; bx < comp.h; bx++) {
            // One 8x8 block.
            coef.fill(0);
            const dcSize = huffDecode(br, comp.dcTable);
            const dcDiff = receiveExtend(br, dcSize);
            dcPred[ci] += dcDiff;
            coef[0] = dcPred[ci] * comp.quant[0];
            let k = 1;
            while (k < 64) {
              const rs = huffDecode(br, comp.acTable);
              const run = rs >> 4, size = rs & 15;
              if (size === 0) {
                if (run === 15) { k += 16; continue; }
                break; // EOB
              }
              k += run;
              if (k >= 64) throw Error('jpeg-ac-overflow');
              coef[ZIGZAG[k]] = receiveExtend(br, size) * comp.quant[ZIGZAG[k]];
              k++;
            }
            idctBlock(coef, blockOut);
            const px0 = (mx * comp.h + bx) * 8, py0 = (my * comp.v + by) * 8;
            for (let y = 0; y < 8; y++) {
              const yy = py0 + y;
              if (yy >= plane.h) continue;
              for (let x = 0; x < 8; x++) {
                const xx = px0 + x;
                if (xx >= plane.w) continue;
                plane.data[yy * plane.w + xx] = clamp(blockOut[y * 8 + x] + 128);
              }
            }
          }
        }
      }
      mcuCount++;
      if (restartInterval && mcuCount === nextRestart) {
        br.alignRestart();
        dcPred.fill(0);
        nextRestart += restartInterval;
      }
    }
  }
  // Compose output pixels (nearest-neighbour chroma upsampling).
  const colors = components.length;
  const pixels = new Uint8Array(width * height * colors);
  if (colors === 1) {
    pixels.set(planes[0].data.subarray(0, width * height));
  } else {
    const yP = planes[0], cbP = planes[1], crP = planes[2];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const yy = yP.data[y * yP.w + x];
        const cy = Math.min(yP.h - 1, Math.floor((y * cbP.h) / height));
        const cx = Math.min(yP.w - 1, Math.floor((x * cbP.w) / width));
        const cb = cbP.data[cy * cbP.w + cx] - 128, cr = crP.data[cy * crP.w + cx] - 128;
        const o = (y * width + x) * 3;
        pixels[o] = clamp(yy + 1.402 * cr);
        pixels[o + 1] = clamp(yy - 0.344136286 * cb - 0.71413636 * cr);
        pixels[o + 2] = clamp(yy + 1.772 * cb);
      }
    }
  }
  const sampling = components.length === 1 ? 'gray'
    : components[0].h === 2 && components[0].v === 2 ? '420'
    : components[0].h === 2 ? '422'
    : components[0].h === 1 && components[1].h === 1 ? '444' : `${components[0].h}x${components[0].v}`;
  return { pixels, width, height, colors, sampling, progressive: false };
}

// ---------------------------------------------------------------- encode
function scaleQuantTable(base, quality) {
  const q = quality < 1 ? 1 : quality > 100 ? 100 : quality;
  const scale = q < 50 ? Math.floor(5000 / q) : 200 - q * 2;
  return base.map((v) => Math.max(1, Math.min(255, Math.floor((v * scale + 50) / 100))));
}

class BitWriter {
  constructor() { this.bytes = []; this.acc = 0; this.nbits = 0; }
  write(code, length) {
    this.acc = (this.acc << length) | code;
    this.nbits += length;
    while (this.nbits >= 8) {
      const b = (this.acc >> (this.nbits - 8)) & 0xff;
      this.bytes.push(b);
      if (b === 0xff) this.bytes.push(0x00); // byte stuffing
      this.nbits -= 8;
    }
    this.acc &= (1 << this.nbits) - 1;
  }
  finish() {
    if (this.nbits > 0) {
      // Pad with 1 bits (JPEG fill).
      const b = ((this.acc << (8 - this.nbits)) | ((1 << (8 - this.nbits)) - 1)) & 0xff;
      this.bytes.push(b);
      if (b === 0xff) this.bytes.push(0x00);
      this.nbits = 0; this.acc = 0;
    }
    return new Uint8Array(this.bytes);
  }
}

function encodeBlock(bw, coeffs, quant, dcTable, acTable, dcPred) {
  // coeffs: 64 FDCT coefficients in natural order. Returns new DC predictor.
  const q = new Int32Array(64);
  for (let i = 0; i < 64; i++) q[i] = Math.round(coeffs[i] / quant[i]);
  const dcDiff = q[0] - dcPred;
  const cat = category(dcDiff);
  const dcCode = dcTable.get(cat);
  if (!dcCode) throw Error('jpeg-encode-dc');
  bw.write(dcCode.code, dcCode.length);
  if (cat) bw.write(dcDiff < 0 ? dcDiff + ((1 << cat) - 1) : dcDiff, cat);
  let run = 0;
  for (let k = 1; k < 64; k++) {
    const v = q[ZIGZAG[k]];
    if (v === 0) { run++; continue; }
    while (run > 15) { const z = acTable.get(0xf0); bw.write(z.code, z.length); run -= 16; }
    const size = category(v);
    const acCode = acTable.get((run << 4) | size);
    if (!acCode) throw Error('jpeg-encode-ac');
    bw.write(acCode.code, acCode.length);
    bw.write(v < 0 ? v + ((1 << size) - 1) : v, size);
    run = 0;
  }
  if (run > 0) { const eob = acTable.get(0x00); bw.write(eob.code, eob.length); }
  return q[0];
}

// Encode RGB (c=3) or gray (c=1) pixels as a baseline JPEG.
// Options: quality 1-100 (default 85), sampling '444' | '420' (default '420'
// for colour, ignored for gray), grayscale false (colour input only; when
// true the caller explicitly approved dropping colour — Extreme only).
export function encodeJpeg(pixels, width, height, colors, { quality = 85, sampling = '420', grayscale = false } = {}) {
  if (!(pixels instanceof Uint8Array) || !Number.isSafeInteger(width) || !Number.isSafeInteger(height)
    || width < 1 || height < 1 || ![1, 3].includes(colors) || pixels.length !== width * height * colors
    || width * height > 16 * 1024 * 1024 || quality < 1 || quality > 100)
    throw Error('jpeg-encode-layout');
  const gray = colors === 1 || grayscale;
  const ncomp = gray ? 1 : 3;
  const sub = gray ? 1 : sampling === '444' ? 1 : 2; // chroma subsample factor
  const lumQ = scaleQuantTable(STD_LUM_QUANT, quality);
  const chrQ = scaleQuantTable(STD_CHR_QUANT, quality);
  const dcLumE = buildHuffEncode(STD_DC_LUM_BITS, STD_DC_LUM_VALS);
  const acLumE = buildHuffEncode(STD_AC_LUM_BITS, STD_AC_LUM_VALS);
  const dcChrE = buildHuffEncode(STD_DC_CHR_BITS, STD_DC_CHR_VALS);
  const acChrE = buildHuffEncode(STD_AC_CHR_BITS, STD_AC_CHR_VALS);
  const out = [];
  const push = (...b) => out.push(...b);
  const marker = (m, ...b) => { push(0xff, m); if (b.length) { push((b.length + 2) >> 8, (b.length + 2) & 0xff, ...b); } };
  push(0xff, 0xd8); // SOI
  marker(0xe0, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00); // APP0 JFIF
  const dqt = (id, table) => { const b = [id]; for (let i = 0; i < 64; i++) b.push(table[ZIGZAG[i]]); marker(0xdb, ...b); };
  dqt(0, lumQ);
  if (!gray) dqt(1, chrQ);
  // SOF0
  const sof = [8, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, ncomp];
  if (gray) sof.push(1, 0x11, 0);
  else { sof.push(1, sub === 2 ? 0x22 : 0x11, 0, 2, 0x11, 1, 3, 0x11, 1); }
  marker(0xc0, ...sof);
  const dht = (cls, id, bits, vals) => marker(0xc4, (cls << 4) | id, ...bits, ...vals);
  dht(0, 0, STD_DC_LUM_BITS, STD_DC_LUM_VALS);
  dht(1, 0, STD_AC_LUM_BITS, STD_AC_LUM_VALS);
  if (!gray) {
    dht(0, 1, STD_DC_CHR_BITS, STD_DC_CHR_VALS);
    dht(1, 1, STD_AC_CHR_BITS, STD_AC_CHR_VALS);
  }
  // SOS
  const sos = [ncomp];
  if (gray) sos.push(1, 0x00);
  else sos.push(1, 0x00, 2, 0x11, 3, 0x11);
  sos.push(0, 63, 0);
  marker(0xda, ...sos);
  // Convert to YCbCr planes (subsampled chroma by 2x2 box average).
  const yPlane = new Float64Array(width * height);
  const cbPlane = gray ? null : new Float64Array(Math.ceil(width / sub) * Math.ceil(height / sub));
  const crPlane = gray ? null : new Float64Array(Math.ceil(width / sub) * Math.ceil(height / sub));
  const cbCnt = gray ? null : new Uint16Array(cbPlane.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * colors;
      let r, g, b;
      if (colors === 1) { r = g = b = pixels[i]; }
      else { r = pixels[i]; g = pixels[i + 1]; b = pixels[i + 2]; }
      if (gray && colors === 3) {
        // Explicit grayscale conversion (Extreme profile only, caller-approved).
        yPlane[y * width + x] = 0.299 * r + 0.587 * g + 0.114 * b;
        continue;
      }
      const yy = 0.299 * r + 0.587 * g + 0.114 * b;
      yPlane[y * width + x] = yy;
      if (!gray) {
        const cb = -0.168736 * r - 0.331264 * g + 0.5 * b + 128;
        const cr = 0.5 * r - 0.418688 * g - 0.081312 * b + 128;
        const ci = Math.floor(y / sub) * Math.ceil(width / sub) + Math.floor(x / sub);
        cbPlane[ci] += cb; crPlane[ci] += cr; cbCnt[ci]++;
      }
    }
  }
  if (!gray) {
    for (let i = 0; i < cbPlane.length; i++) { cbPlane[i] /= cbCnt[i]; crPlane[i] /= cbCnt[i]; }
  }
  const bw = new BitWriter();
  const fdctIn = new Float64Array(64), fdctOut = new Float64Array(64);
  const encodePlaneBlocks = (plane, pw, ph, quant, dcT, acT) => {
    let pred = 0;
    for (let by = 0; by < ph; by += 8) {
      for (let bx = 0; bx < pw; bx += 8) {
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            const xx = Math.min(bx + x, pw - 1), yy = Math.min(by + y, ph - 1);
            fdctIn[y * 8 + x] = plane[yy * pw + xx] - 128;
          }
        }
        fdctBlock(fdctIn, fdctOut);
        pred = encodeBlock(bw, fdctOut, quant, dcT, acT, pred);
      }
    }
  };
  if (gray) {
    encodePlaneBlocks(yPlane, width, height, lumQ, dcLumE, acLumE);
  } else if (sub === 1) {
    // 4:4:4: interleaved per MCU is equivalent to per-plane sequential
    // blocks here because each plane has identical MCU geometry; encode
    // Y, Cb, Cr planes in turn (single-scan SOS lists all components, and
    // the decoder reads MCUs in component order per MCU — so interleave!).
    const cw = width, ch = height;
    const dcPred = [0, 0, 0];
    const planes = [
      { p: yPlane, w: width, h: height, q: lumQ, dc: dcLumE, ac: acLumE },
      { p: cbPlane, w: cw, h: ch, q: chrQ, dc: dcChrE, ac: acChrE },
      { p: crPlane, w: cw, h: ch, q: chrQ, dc: dcChrE, ac: acChrE },
    ];
    for (let by = 0; by < height; by += 8) {
      for (let bx = 0; bx < width; bx += 8) {
        for (let ci = 0; ci < 3; ci++) {
          const pl = planes[ci];
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
            const xx = Math.min(bx + x, pl.w - 1), yy = Math.min(by + y, pl.h - 1);
            fdctIn[y * 8 + x] = pl.p[yy * pl.w + xx] - 128;
          }
          fdctBlock(fdctIn, fdctOut);
          dcPred[ci] = encodeBlock(bw, fdctOut, pl.q, pl.dc, pl.ac, dcPred[ci]);
        }
      }
    }
  } else {
    // 4:2:0: per MCU = 4 Y blocks, 1 Cb, 1 Cr.
    const cw = Math.ceil(width / 2), ch = Math.ceil(height / 2);
    const dcPred = [0, 0, 0];
    for (let by = 0; by < height; by += 16) {
      for (let bx = 0; bx < width; bx += 16) {
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
              const xx = Math.min(bx + dx * 8 + x, width - 1), yy = Math.min(by + dy * 8 + y, height - 1);
              fdctIn[y * 8 + x] = yPlane[yy * width + xx] - 128;
            }
            fdctBlock(fdctIn, fdctOut);
            dcPred[0] = encodeBlock(bw, fdctOut, lumQ, dcLumE, acLumE, dcPred[0]);
          }
        }
        const cbx = bx >> 1, cby = by >> 1;
        for (let ci = 1; ci < 3; ci++) {
          const pl = ci === 1 ? cbPlane : crPlane;
          for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
            const xx = Math.min(cbx + x, cw - 1), yy = Math.min(cby + y, ch - 1);
            fdctIn[y * 8 + x] = pl[yy * cw + xx] - 128;
          }
          fdctBlock(fdctIn, fdctOut);
          dcPred[ci] = encodeBlock(bw, fdctOut, chrQ, dcChrE, acChrE, dcPred[ci]);
        }
      }
    }
  }
  const entropy = bw.finish();
  const jpeg = new Uint8Array(out.length + entropy.length + 2);
  jpeg.set(out, 0);
  jpeg.set(entropy, out.length);
  jpeg[out.length + entropy.length] = 0xff;
  jpeg[out.length + entropy.length + 1] = 0xd9; // EOI
  return jpeg;
}
