# Build 5 block streaming — experimental

This is the CBS Build 5 experiment, not a published version or the older Alpha.3 internal Build 5 row optimization. Branch dev-cbs-build5-block-stream. 4A and 4E remain the frozen reference pipelines; production and Toolbox are unchanged.

## Architecture
4E yields individual borrowed threshold rows to a PNG encoder, which copies each row into a raw block. Build 5 writes guarded 4A threshold results directly into filter-0 PNG scanlines in newly allocated owned blocks, at most 65,536 bytes. One async handoff per block, no per-row copy, no full binary intermediate or separate row buffer. A single cooperative 16 ms time-slice scheduler checks every 16 rows; fixed yieldRows is supported. Abort checks per row and around yielding, and iterator cleanup on failure. Native CompressionStream and PNG format unchanged. This bundles block generation and scheduling changes; benchmark cannot isolate their individual effects.

At 3072×4080 the plan charges 49,152 bytes of columns and 64,533 bytes of staging, totaling 113,685 bytes (111.02 KiB). 4E charges 116,757 bytes, baseline 4A+PNG 12,598,293. One staging block is counted; native stream queues may retain more blocks and input, compressed output, GC and native overhead are not counted. No physical RAM claim.

## Tests and targets
Node 22/24 correctness; independent reference pixels across clipped windows and extremes; PNG CRC and Node zlib verification; budget boundaries, block ownership, abort/retry, monotonic progress and malformed streams. Chrome UI cancellation and balanced six-order pipeline tests (6 warmups, 12 measured rounds; shadowed 1/3/12.53 MP and noise/uniform 3 MP). Timings exclude fixture generation and decode/parity checks. Target on Android: <400 ms complete 12.53 MP pipeline, <128 KiB tracked allocation, exact pixels, no new dependencies. Targets are not results.

## Lab
benchmarks/competitive/build5-browser/index.html on HTTPS or localhost. Six fixture types; three resolutions; fresh worker, JSON export, cancellation. External preview and Android need separate verification. Begin at 1 MP. No offline reload cache; no network computation once loaded. Release requires same-session comparisons on Android, real scans, physical RAM and low-memory validation. Do not promote if results regress or parity fails.
