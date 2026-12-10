# CUPE C19 Research & Benchmark Report

**Branch:** `research/c19-compression-redesign`  
**Base commit:** `d635affa88c88e9d793f702a0fa4d3717c0e2a6e`  
**Test environment:** Android arm64 (Node.js v26.13.1, pinned QPDF 12.2.0 WASM)

---

## 1. Measured Benchmark Results

All results below were measured directly on this Android arm64 device via `node benchmarks/c19/run-c19-benchmarks.mjs` (raw outputs in `benchmarks/c19/results/c19-benchmark-report.json` and `.csv`).

### C19.3 — SHA-256 Strategies

| Size | Strategy | Actual Alg | Wall (ms) | Read (ms) | Compute (ms) | Throughput (MiB/s) | Est. Peak Buffer |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| 1 MiB | `js-reference` | `js-reference` | 75.81 | 2.83 | 72.77 | 13.19 | 513 KiB |
| 1 MiB | `js-optimized` | `js-optimized` | 12.53 | 2.06 | 10.48 | 79.81 | 257 KiB |
| 1 MiB | `adaptive` | `webcrypto` | 7.19 | 1.68 | 5.39 | 139.08 | 1,024 KiB |
| 10 MiB | `js-reference` | `js-reference` | 452.86 | 22.28 | 428.89 | 22.08 | 513 KiB |
| 10 MiB | `js-optimized` | `js-optimized` | 125.52 | 20.98 | 103.98 | 79.67 | 257 KiB |
| 10 MiB | `webcrypto` | `webcrypto` | 38.54 | 11.61 | 24.97 | 259.47 | 10,240 KiB |
| 10 MiB | `adaptive` | `js-optimized` | 124.01 | 20.93 | 102.76 | 80.64 | 257 KiB |
| 25 MiB | `js-reference` | `js-reference` | 1,112.47 | 55.81 | 1,056.02 | 22.47 | 513 KiB |
| 25 MiB | `js-optimized` | `js-optimized` | 307.65 | 54.49 | 253.02 | 81.26 | 257 KiB |
| 25 MiB | `webcrypto` | `webcrypto` | 84.30 | 34.28 | 45.98 | 296.56 | 25,600 KiB |
| 25 MiB | `adaptive` | `js-optimized` | 308.12 | 49.37 | 258.24 | 81.14 | 257 KiB |

**Speedup:** `js-optimized` is **3.61x–6.05x faster** than `js-reference` while cutting peak buffer usage in half (257 KiB vs 513 KiB). `adaptive` achieves **10.5x speedup** at 1 MiB via WebCrypto within the 4 MiB conservative memory admission cap, and safely falls back to bounded `js-optimized` at 10–25 MiB.

### C19.4 — QPDF 4-Phase Lifecycle (check → inspect → compress → check)

| Mode | Total (ms) | Max WASM Linear Memory | Recycles | Speedup vs Cold |
| :--- | ---: | ---: | ---: | ---: |
| `cold` | 402.36 | 16.44 MiB | 0 | 1.00x |
| `warm-uncached` | 225.26 | 16.44 MiB | 0 | 1.79x |
| `persistent-cached` | 186.34 | 16.44 MiB | 0 | 2.16x |
| `persistent-reused` | 89.33 | 16.44 MiB | 0 | 4.50x |

```mermaid
xychart-beta
  title "QPDF 4-Phase Lifecycle Time (ms, lower is better)"
  x-axis ["cold", "warm-uncached", "persistent-cached", "persistent-reused"]
  y-axis "Time (ms)" 0 --> 450
  bar [402.36, 225.26, 186.34, 89.33]
```

### C19.5–C19.9 — Controlled End-to-End (12-image uncompressed scan, >8 images)

| Route | Input (B) | Output (B) | Saved | Images Processed | Wall (ms) | Process RSS |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `qpdf-only` | 39,835 | 3,091 | 92.24% | 0 | 62.68 | 128.8 MiB |
| `c19-9-integrated` | 39,835 | 3,419 | 91.42% | 12 / 12 | 71.62 | 129.5 MiB |

---

## 2. Rejected Approaches & Known Limitations

- **Direct `instantiateWasm` / `wasmBinary` flags in `qpdf.js`**: Rejected because the pinned QPDF 12.2.0 Emscripten build does not compile with those hooks. Solved instead via `instantiateQpdfModule` intercepting `WebAssembly.instantiate` with a cached `WebAssembly.Module`.
- **Custom streaming PDF writer (C19.8)**: Not implemented because QPDF JSON v2 `datafile` binary patching passed all byte-preservation and `--check` gates without Base64 overhead.
- **Browser-dependent validation (Pending Android browser run)**: Headless Chromium / Playwright is not installed in this Termux environment, so browser-specific `Worker` + `OPFS` + `WORKERFS` end-to-end timings on the Apollo 11 Flight Plan PDF are **pending physical Android browser testing** (see Section 4).

---

## 3. Release-Candidate Assessment

- **Unit & Integration Tests:** 58 / 58 tests passing (`tests/*.test.js`, `profile.test.js`, `registry.test.mjs`, `report-model.test.mjs`).
- **Recommendation:** Ready for Android Chrome manual/automated verification in the Combined Performance Lab (`c19-9` route) before considering V6.0 merge.

---

## 4. Exact Instructions for Android Testing

1. Serve the repository locally (or open the hosted GitHub Pages build from this branch):
   ```bash
   cd CUPE && python3 -m http.server 8080
   ```
2. On the Android phone (4 GB RAM), open Chrome to:
   `http://localhost:8080/labs/combined/muse-v5107/labs/performance/`
3. Tap **Load & verify engine** to download and SHA-256-verify `qpdf.js` and `qpdf.wasm`.
4. Select the Apollo 11 Flight Plan PDF (10.95 MB) and run each route with **Lossless** JPEG profile:
   - `C19.9 Integrated · Adaptive + Binary + Uncapped` (Planner mode: `Balanced`)
   - `Single CUPE pass · C19.2 experiment`
   - `QPDF only · diagnostic reference`
5. Tap **Run JSON** / **Session JSON** / **Save to history** after each run to record stage timings, image coverage (verify >8 images processed), and cleanup status in Benchmark Center.
