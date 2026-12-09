# C18.1–C18.4 — streaming output and candidate lifetime
9 Dec 2026. Node 22.16.0 Linux AMD EPYC 9V74, 4 GiB cgroup. Experimental research only.

## Changes
R6 accepts legacy Uint8Array results (default staged mode unchanged), or async iterable Uint8Array chunks plus a caller-supplied streamVerifier with update/finish methods. Explicit staging:'direct' bypasses R5 internal staging, but still requires transactional sink rollback. Direct stream bytes are tentative until verification and cleanup finish; do not use a sink which exposes writes immediately. maxStageBytes limits total per item even in direct mode; chunkBytes limits each chunk. Driver estimates must cover working set, sink retention and source allocations. Fixed storage partition is still reserved in direct mode; not optimized yet. allocateOwned ties a buffer to a lease and rejects getter after release; existing aliases cannot be revoked and GC is not guaranteed. Candidate vault uses R5 to stage and independently verify one candidate, retain first smallest verified winner, delete losers, and read winner to caller. Original input and route dependencies are caller responsibilities, not automatically retained. The store must be dedicated to the vault, callbacks must be trusted/cooperative, consume views within call, not retain read handles, and await all work. On abort prior to selection, old winner remains. Cleanup errors surface; close remains required. No PDF semantics or adaptive route logic added.

## Tests
9/9 new tests pass: direct/staged stream, legacy buffer, rollback after verification failure/chunk cap/abort, generator closure and restart, owned lease, memory/disk vault selection including rejected candidate/tie/abort and cleanup. Full old suite not rerun. No browser/OPFS, Android, real PDF or real QPDF executed. No new dependency.

## Tournament
36 fresh subprocess jobs, 4 sizes x 3 modes x 3 repeats. Four deterministic synthetic candidate lengths 100%,90%,80%,85% of stated scale; all four generated and SHA256 checked; winning 80% byte sequence identical across all routes/repeats. Simultaneous holds all full arrays; sequential RAM retains winner and active candidate; disk-stream produces 256 KiB chunks and uses actual R5 disk vault, verifies each from disk and reads winner. This is a comparison of artifact handling strategies, not compression algorithms. Includes generation, hashing, selection, and cleanup. Disk stream additionally pays file I/O. RSS from process.resourceUsage().maxRSS (KiB), not device memory, and does not include kernel page cache. Tracked figures have different scope: RAM counts retained candidate lengths; disk counts store scratch leases only (producer chunk and native allocations excluded). No forced GC.

| Scale MiB | Simultaneous ms / RSS MiB | Sequential RAM ms / RSS MiB | Disk stream ms / RSS MiB |
|---:|---:|---:|---:|
| 10 | 79.48 / 64.48 | 75.64 / 55.74 | 117.14 / 48.24 |
| 30 | 216.16 / 135.48 | 184.31 / 105.39 | 281.72 / 51.99 |
| 48 | 301.93 / 199.61 | 432.42 / 151.52 | 512.69 / 52.54 |
| 100 | 657.66 / 383.98 | 608.84 / 298.73 | 1027.93 / 67.14 |

Disk 100 MiB: 82.5% lower RSS, 56.3% longer elapsed vs simultaneous, peak staged files total 190 MiB, store tracked scratch 256 KiB. Zero store files/leases at close and temp directory removed in all disk jobs. RAM retention still has GC overhead; 48 MiB sequential is slower and one sample retained nearly baseline RSS. No automatic crossover chosen. Preserve default legacy staging, opt in to direct only with a real transactional sink. The synthetic result is not a forecast for Muse's compressor: it may need full-file QPDF buffers, source, dependencies and native working memory. 100 MiB artifact scale does not alter the PDF input cap.

## Reproduce
From repo root:
```sh
node --test src/core/experimental/c18.test.mjs
node src/core/experimental/c18-bench.mjs c18-results.jsonl
```
CSV groups all 36 measurements by scale/mode/repeat; ms rounded to six decimals. Full JSONL in local evidence. Next: real-codec integration when source delivered, cleanup failure injection, OPFS, worker recycling, explicit dependency artifact ownership and real browser/Android gate. Do not merge or change Toolbox.
