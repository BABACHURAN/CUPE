# C19.9.2 research preview

Separate from C19.9.1. Fast mode skips already-fax-compressed images when an independently structurally checked smaller QPDF reference is available. Image budgets (8/24/64 images, 3/8/18 seconds) are heuristics, not hard total-job deadlines. Per-call worker timeouts constrain extraction/encoding; OPFS writes and reconstruction/validation can exceed the image budget. Partial accepted streams may be used after an extraction failure. No codec or quality profile changes. MEMFS uses the prior 8/16 MiB device-hint admission threshold; larger input uses WORKERFS. Physical memory is unverified. Original QPDF and custom candidates continue to undergo inventory/check validation and smallest-candidate selection. No native app changes.

14 synthetic policy assertions and a syntax parse were executed in a JS isolate during staging; not a browser or Android benchmark. No claim of speedup or render parity. Preserve originals. Setup still requires pinned engine download.

Run the committed policy tests with `node --test labs/combined/c19-9-1-preview/labs/performance-v992/work-budget.test.js`. The Node suite is provided for reproducibility and has not been executed in this connector environment; the final-batch timeout policy was checked separately in the JS isolate.
