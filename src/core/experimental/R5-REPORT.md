# CUPE Core R5 — experimental shared storage
Node v22.16.0, 9 Dec 2026. Local tests: 4/4 passed, including 100 write/read/delete cycles per backend (200 total), quota, cancellation, busy rejection, and cleanup failure. R1–R4 separately rerun: 21/21 passed locally (R3/R4 publication still pending).
 
| Workload | Backend | Median total ms (3 runs) | Peak tracked MiB |
|---|---|---:|---:|
| 32 MiB | memory | 96.66 | 32.25 |
| 32 MiB | Node disk | 94.19 | 0.25 |
| 128 MiB | memory | 223.02 | 128.25 |
| 128 MiB | Node disk | 319.69 | 0.25 |

12/12 source/output SHA-256 comparisons matched; all closed stores reported zero remaining files and tracked bytes. Timing includes write, read, hash and close; excludes backend initialization. Synthetic repeating 256 KiB source, not PDFs. Tracked memory is not RSS/PSS; OS cache, caller buffers and native memory excluded. Disk results do not validate OPFS or Android. OPFS adapter authored but not executed. No automatic fallback or threshold selected. Caller chooses backend, keeps source and sink bounded, and closes after pending operations settle. Source and sink must cooperate with abort; no hard abort of native I/O. Job directory cleanup on explicit close; crash recovery and output adoption deferred to R7. Existing modules untouched.

From repository root:
```sh
node --test src/core/experimental/temp-store.test.mjs
node src/core/experimental/storage-benchmark.mjs > storage-results.json
```
