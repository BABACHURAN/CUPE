# CBS Build 5.1 — research and optimization experiment

Goal: improve the complete binary-scanner-to-PNG pipeline while preserving decoded pixels and memory efficiency. A 50% throughput improvement (1.5x speed, 33.3% shorter time) is a stretch target, not an observed result; 50% shorter time would require 2x throughput. Production and Toolbox unchanged.

## Research sources
- [WHATWG HTML timers](https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html): deeply nested short timers can be clamped to 4 ms. Actual delay must be measured.
- [Chrome scheduler.yield guidance](https://developer.chrome.com/blog/use-scheduler-yield): cooperative continuation scheduling; [MDN scheduler.yield](https://developer.mozilla.org/en-US/docs/Web/API/Scheduler/yield) documents Worker availability and feature detection. Use MessageChannel fallback where available, then timer; no microtask-only yield.
- [W3C PNG third edition](https://www.w3.org/TR/2025/REC-png-3-20250624/): grayscale supports 1-bit samples, packed most-significant bit first, with row padding. Binary Sauvola outputs 0/255 already, so 1-bit grayscale represents the same decoded black/white samples. This changes the encoding contract, not visual resolution or thresholding quality. Never use it for continuous-tone images. Existing 8-bit path stays available. PDF assembly and downstream consumer compatibility must be verified before promotion.
- [PNG encoder recommendations](https://www.libpng.com/pub/png/spec/1.2/PNG-Encoders.html): filter 0 is a reasonable starting point for low-bit-depth images.
- [WHATWG Compression](https://compression.spec.whatwg.org/) and [Streams](https://streams.spec.whatwg.org/): retain native zlib/DEFLATE and backpressure rather than adding a compression dependency.
- [DFKI, Shafait et al., integral-image Sauvola](https://www.dfki.de/en/web/research/projects-and-publications/publication/2676/): constant-time local statistics; existing CUPE rolling sums already avoid radius-squared work and full-image integral buffers. Do not switch to integral images merely on the basis of this paper.

## Controlled candidates
Frozen 4A+PNG and 5 (8-bit, timer16); T32 (timer32, 8-bit); Y16 and Y32 (feature-detected native scheduler, 16/32 ms, 8-bit); P32 (same as Y32 but 1-bit packed output). Preserve guarded threshold math, dimensions, radius, k and R. P32 uses an extra borrowed width-byte row to pack into owned staging blocks. All use filter 0 and native deflate. T32/Y16/Y32 change the scheduler implementation; compare paired results, not previous CI absolute timings.

3072x4080 raw scanline bytes: 12,537,840 for 8-bit vs 1,570,800 for 1-bit (87.47% smaller before deflate, not compressed file savings). Staging handoffs 195 vs 24. P32 tracked allocation 117,674 B (~114.92 KiB); 8-bit variants 113,685 B. One staging block and scratch charged, native streams/queues, full input and retained PNG excluded. No physical RAM inference. Cancellation checks remain per row; 32 ms target slices do not guarantee a hard response deadline.

## Tests and gates
Node 22/24 regression; independent reference, odd-width padding and exhaustive byte packing; CRC/zlib; abort/retry and budget. Chrome six-engine balanced Williams order, 6 warmup + 12 measured; 1/3/12.53 MP, noise/uniform; separate diagnostic session (yield count, wait and residual wall time, not CPU time). Independent native browser decode on odd-width fixture. Only uninstrumented comparisons support performance claims. Android, actual scans, physical RAM and PDF consumer compatibility pending. No new dependencies, no silent quality reduction, no automatic switch to packed output. Aim for sub-400ms 12.53 MP Android, then consider PDF engine instead of indefinite scanner micro-optimization.
