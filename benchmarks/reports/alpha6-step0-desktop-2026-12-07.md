# Alpha 6 Step 0 — desktop baseline failure reproduction (2026-12-07)

Source: [CI run 47765123883](https://github.com/BABACHURAN/CUPE/actions/runs/47765123883), jobs 146448406134 (500 pages) and 146448406651 (2 pages). Pinned Toolbox revision 5624c662bf3d7289bf19c4ed0b282301d2525ed2. Instrumented core Balanced path (150 DPI, JPEG quality .75), not full production UI. Fixed-order single sessions, headless Chromium on Linux, no paired comparison or warmup. PSS is sampled browser process-tree total, not instantaneous peak or JS heap. Raw evidence is in CI artifacts, not yet committed; this report transcribes verified job logs.

| Fixture | Pages | Input bytes | Output bytes | Status | Wall time ms | Sampled peak PSS KiB |
|---|---:|---:|---:|---|---:|---:|
| Grayscale JPEG | 500 | 323534791 | — | Browser target crashed | — | 15330927 |
| Text/vector | 500 | 1747888 | 79814024 | Complete | 17695 | 393124 |
| Mixed | 500 | 162661490 | 86647837 | Complete | 41144 | 9548335 |

Scan last emitted checkpoint: embed, page 480/500, elapsed 71798.3 ms. Actual crash stage/time not captured; stage checkpoint sampled every tenth page, and further progress may have occurred. Error: page.waitForFunction: Target crashed. No output reported. Large sampled PSS supports memory pressure as a hypothesis but does not establish OOM or identify a specific library as root cause. Vector output grew about 45.66×; mixed output shrank about 46.73%. Output quality, qpdf output checks and semantic preservation were not performed by this baseline harness. CI success means diagnostic job completed, not all compression runs succeeded.

Input fixture qpdf checks and page count checks passed for all four valid 500-page corpus files (including bitonal); only scan/vector/mixed ran through baseline. Bitonal, encrypted, truncated and bounded-expansion cases not processed by baseline. Two-page smoke sessions all completed; input/output bytes scan 1294539/373893, vector 7117/298919, mixed 651565/335900; active PSS unavailable due to short sessions.

## Evidence
- [500-page raw CI evidence](https://github.com/BABACHURAN/CUPE/actions/runs/47765123883/artifacts/16035968675)
- [2-page raw CI evidence](https://github.com/BABACHURAN/CUPE/actions/runs/47765123883/artifacts/16035552770)
- Input SHA-256: scan 5f6ffc960adfc1873e989b33859bd4c2b6398857562991b111e4b15bb2e37db8; vector 432a08d8e1493cb8296b2b7518e1e639ebafdf52b14b809049fc3f975a88279d; mixed 6715be41156a7232b5b4addfd4b78a8096dc42c2b0a855f3bf9e80309b5e25aa; bitonal 2d060ff28053064ef84ae9591e04f3486c09b90f1ca61ab90796d082b0d6a1bf.

## Next gate
Physical Android Monitor v2 testing after smoke and staged smaller inputs, then controlled 500-page runs if safe. Capture stage checkpoints and process coverage. Reproduce actual Toolbox UI separately and inspect OS crash/memory diagnostics, before attributing cause. No candidate architecture changes until Step 0 review. No physical phone or 2 GB results, no real-world corpus, no repeated timing or comparative engine benchmark. Main, Toolbox production and historical release tags unchanged.
