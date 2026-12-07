# Build 4C–4E research results — 2026-12-07

[CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47727543473) passed Node 22/24 regression, frozen kernel verification, browser lab cancellation/retry and benchmark tests. [Raw Chrome report](https://github.com/BABACHURAN/CUPE/actions/runs/47727543473/artifacts/16019828595) · [Standalone lab package](https://github.com/BABACHURAN/CUPE/actions/runs/47727543473/artifacts/16020192929). Values derived from CI log summaries, not independent inspection of artifact bytes. Linux headless Chrome; source revision 95d2c2c289cb900a7b3e506cc32d0c813ffbfdd7.

## Kernel results
8 warmups, 16 measured rounds, balanced order. Synthetic seed 42; radius 15, k .2, R 128. Medians in ms. Candidate throughput is paired 4A/candidate timing ratio.

| Size | Fixture | Offset | B3 | 4A | 4C | 4D | 4C ratio | 4D ratio |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1000x1000 | shadowed | 0 | 9.90 | 9.00 | 8.95 | 9.00 | 1.0111 | 1.0000 |
| 1500x2000 | shadowed | 1 | 29.35 | 26.30 | 26.20 | 26.30 | 1.0019 | 1.0000 |
| 3072x4080 | shadowed | 0 | 135.05 | 121.65 | 121.20 | 121.80 | 0.9992 | 0.9975 |
| 3072x4080 | shadowed | 1 | 135.45 | 120.10 | 120.40 | 120.40 | 1.0000 | 1.0013 |
| 1500x2000 | noise | 2 | 63.55 | 59.65 | 59.75 | 59.35 | 1.0000 | 1.0050 |
| 1500x2000 | uniform | 3 | 30.55 | 25.65 | 25.55 | 25.50 | 1.0059 | 1.0098 |

Kernel measured comparisons: 1683240960; zero mismatches. 4C and 4D have no meaningful throughput gain over 4A (paired ratios approximately 0.999–1.011 and 0.998–1.010 respectively). 4D retains 16w bytes between jobs, without output aliasing. No physical memory/GC benefit established.

## PNG pipeline results
4 warmups and 4 measured pairs, alternating order. Full 4A binary output + native PNG vs 4E row-to-PNG. Verification decodes images outside timing.

| Size | Fixture | Offset | 4A + PNG ms | 4E ms | 4A tracked bytes | 4E tracked bytes | Paired throughput ratio |
|---|---|---:|---:|---:|---:|---:|---:|
| 1000x1000 | shadowed | 0 | 13.00 | 14.40 | 1065065 | 82065 | 0.9076 |
| 1500x2000 | shadowed | 1 | 36.70 | 40.65 | 3064543 | 90043 | 0.9312 |
| 3072x4080 | shadowed | 0 | 160.30 | 189.80 | 12598293 | 116757 | 0.8520 |
| 3072x4080 | shadowed | 1 | 155.50 | 188.35 | 12598293 | 116757 | 0.8282 |
| 1500x2000 | noise | 0 | 290.65 | 310.50 | 3064543 | 90043 | 0.9288 |

Decoded comparisons: 128270080; zero mismatches. 4E measured explicit working allocation is 116757 bytes at 12.53 MP vs 12598293 bytes baseline (99.07% reduction). Median latency increases 18.4% and 21.1% at 12.53 MP. Short pipeline samples are preliminary. Native stream queues, retained PNG chunks, full grayscale input, JS overhead, verification buffers and physical RAM are excluded from tracked bytes.

## Decision
Keep 4A as performance-first kernel candidate. Do not promote 4C or 4D on speed evidence. Keep 4E as a memory-first experimental pipeline, not an unconditional replacement. Validate real scans, Android performance and physical PSS; improve block-level row production to reduce async overhead if warranted. No changes to main or Toolbox, no release promotion. Lab verified locally in headless Chrome; external hosting and Android execution not independently verified.
