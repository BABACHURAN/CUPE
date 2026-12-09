# R9/R10 development checkpoint — NOT benchmark-validated
The original Alpha 4 P32 engine is imported, not rewritten. Frozen source blobs: scan-lab/engine.js ef31025fa3e03a7729d0abe49bf3dd9ba22bfbfb; build51-sauvola.js 7c4987afe7ba0e9454d53909d476151821826112; build51-png.js 01875c77ba3881f4c8e70e33ad56bf1eb714f448. P32 performs adaptive binary Sauvola and 1-bit PNG encoding; no physical page-corner detection, automatic crop, deskew or perspective correction.

R9 pure policy: 12 logic cases executed successfully in a JS isolate. The 262144-pixel threshold is provisional, NOT measured. Interactive route defaults to worker; explicitly requested direct route is possible. R10 experimental driver connects the unchanged scan function to R6, with an explicit 16 Mi-pixel admission cap, read-only input, transferable worker snapshot, structural PNG verification and Node/browser worker entrypoints. Native compressor allocations not bounded by estimates; R6 staging still mandatory. No pixel changes intended. No claims of pixel parity, acceleration, browser validation or reduced memory until actual execution.

Local runner could not resolve raw.githubusercontent.com and could not acquire a complete exact-source checkout during this turn. The P32 adapter and benchmark harness have NOT been executed. Reproduce in a trusted checkout of research/cupe-core using Node 22+:
```sh
node --test src/core/experimental/execution-policy.test.mjs
node src/core/experimental/p32-tournament.mjs p32-r10-results.jsonl
```
Fresh subprocess per row, three repeats, same deterministic input, original/direct/worker, decoded pixel comparison outside timing, maxRSS captured before parity reference. Original and R6 tracked metrics are differently scoped and must not be compared as if identical; use process maxRSS only as a desktop metric. No main/Muse/Toolbox changes.
