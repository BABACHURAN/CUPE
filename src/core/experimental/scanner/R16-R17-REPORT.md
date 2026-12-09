# CUPE R16–R17 experimental scanner
9 December 2026. Node 22.16.0, Linux, Intel Xeon Platinum 8573C, cgroup 4 GiB. R15 pipeline, geometry and filter source hashes matched GitHub. Local reproduction tree uses previously checksum-verified P32 extracts rather than a full checkout. No physical device results.

R16 writes corrected bands into one RGBA or grayscale destination, and filters completed bands in place after building the original illumination field. Original interpolation/rounding and P32 mathematics unchanged. R1 budget reserves a conservative estimate (not actual peak memory or an allocation sandbox). Input, output and stage allowances included; native/GC/canvas not bounded. No complete R6 migration or persistent workers.

## Results
60/60 benchmark jobs: 2 input sizes, 5 modes, 2 versions, 3 repeats, fresh Node subprocess each. Identical deterministic color fixtures (varying alpha), skewed known corners. All output SHA-256 hashes match per size/mode, 126,801,840 compared output pixels, exact samples (RGBA included) or decoded P32 pixel parity. Timing excludes the baseline parity check and input generation; maxRSS captured before reference verification. Includes geometry and filters, P32 PNG encoding only, not other mode PNG export. Initial large run interrupted at 14 rows; resumed remaining cells using checkpoints, all 60 complete. Timing variation and interruption reduce certainty of small effects.

| Mode | 1 MP R15/R16 ms | 1 MP RSS MiB R15/R16 | 12.53 MP R15/R16 ms | 12.53 MP RSS MiB R15/R16 |
|---|---:|---:|---:|---:|
| Original | 124.94 / 91.83 | 48.91 / 43.24 | 1281.88 / 865.20 | 172.08 / 141.82 |
| Magic Color | 181.60 / 181.32 | 49.84 / 48.40 | 1660.43 / 1621.91 | 163.43 / 146.92 |
| Grayscale | 154.35 / 153.15 | 47.05 / 45.31 | 1315.38 / 1324.54 | 148.43 / 116.31 |
| Fine Text | 147.60 / 160.11 | 47.97 / 44.97 | 1447.43 / 1338.44 | 152.00 / 116.88 |
| P32 | 178.65 / 174.39 | 52.50 / 49.89 | 1046.03 / 1021.89 | 149.59 / 113.43 |

Medians of three. 12.53 MP RSS reduction 10.1–24.2%; latency reductions -0.7–32.5%. Fine Text at 1 MP slower by 8.48%. Large original fastest improvement; tiny differences inconclusive. R15/R16 outputs 800x780 and 2459x3184. R16 estimated bytes are not comparable to physical peak. No silent changes to resolution or quality. 18/18 local regression tests (2 existing P32 + 16 new R16) passed; synthetic identity/skew/color/alpha, cancellation, budget, restart. Full prior suite not rerun.

## Reproduce
From repo root:
```sh
node --test src/core/experimental/p32-validation.test.mjs src/core/experimental/scanner/r16.test.mjs
cd src/core/experimental/scanner
node r16-bench.mjs new-1mp.jsonl 1000 1000
node r16-bench.mjs new-12mp.jsonl 3072 4080 8
```
Repeat second command until all 30 rows; same file resumes. Use new filenames for fresh measurements. CSV contains all measured rows with time rounded to microseconds, not original JSONL ordering. Archive retains original local logs.

## R17 Android comparison lab
R15/R16 selector; same input/corners/filter, separate decode/read, process, export, worker and elapsed-through-worker timings; per-run JSON and PNG downloads. Successful run reports only; record failures and cancellation manually. Shared export code for both routes; P32 process includes PNG encoding. Browser JS syntax checked; actual UI and Android NOT run. No claim of offline reload support. Use separate local server and ADB reverse instructions in R17-ANDROID.md. Main, Toolbox and Muse branches untouched.
