# Build 4C–4E — Android 12.53 MP results (2026-12-07)

Source: two user-supplied CBS-4CE-1 JSON reports, parsed in full and recomputed from raw measured rounds. Chrome 158 mobile, navigator.deviceMemory 4 GiB (browser-reported), 8 logical CPUs. Shadowed synthetic fixture 3072×4080, seed 42, SHA-256 911b1e9d67a0541ea87eac499eda5c81c715484c6edaf608ccb212eb66556b77; radius 15, k .2, R 128; budget 64 MiB. Both reports complete, offset 0, 8 warmup and 16 measured rounds. No physical memory sampling.

## Kernel
| Engine | Median ms | IQR ms | Min–max ms | Paired B3/candidate ratio | Wins vs B3 |
|---|---:|---:|---:|---:|---:|
| 3 | 284.15 | 4.725 | 280–301.2 | 1.0000 | — |
| 4A | 242.55 | 4.300 | 238.3–250.8 | 1.1813 | 16/16 |
| 4C | 251.45 | 2.950 | 246.7–258.7 | 1.1352 | 16/16 |
| 4D | 242.05 | 2.575 | 239.1–250.0 | 1.1746 | 16/16 |

All four measured orders occurred four times. 4D vs 4A paired throughput ratio 1.00125, 8/16 wins; 4C vs 4A ratio .96921, 0/16 wins. All kernels peak tracked allocation 12,582,912 bytes; 4D additionally reports 49,152 bytes retained scratch between jobs (already charged during jobs). 601,620,480 measured and 902,430,720 including warmup comparisons, zero mismatches.

## PNG pipeline
| Engine | Median ms | IQR ms | Min–max ms | Tracked bytes | PNG bytes |
|---|---:|---:|---:|---:|---:|
| 4A+PNG | 388.80 | 8.500 | 380.2–398.1 | 12,598,293 | 66,407 |
| 4E | 513.50 | 16.275 | 495.8–555.8 | 116,757 | 66,407 |

Both orders occur eight times. 4E slower in all 16 pairs. Paired baseline/candidate throughput ratio .74704; ratio of medians latency increase 32.073%; median paired latency increase 33.862%. Explicit tracked allocation reduction 99.0732%, 12,481,536 bytes saved. Equal decoded pixels and PNG file sizes do not establish identical compressed bytes. 200,540,160 measured and 300,810,240 including warmups comparisons, zero mismatches. Combined measured comparisons 802,160,640, including warmups 1,203,240,960, zero mismatches.

## Decision
Retain 4A as speed-first candidate; 4D offers no demonstrated meaningful speed gain, 4C regresses on this phone fixture. Keep 4E as experimental low-tracked-memory pipeline, not default. Next optimization: synchronous production of a whole bounded PNG staging block rather than async iteration per row, with cooperative cancellation and progress retained. Proposed only, not implemented here. Validate Android physical memory, additional image content and cold starts before release. Synthetic fixture only, no 2 GB phone validation. No changes to main or Toolbox.

## Source provenance
Raw reports supplied in chat, not archived in repository:
- cupe-4ce-kernel-shadowed-3072x4080-1796608909890.json — SHA-256 6ba66936e6761ac83cba99ed0cd6712c2965768bc479f940b2bab6d667930a8e
- cupe-4ce-pipeline-shadowed-3072x4080-1796608951963.json — SHA-256 24857bbbbaf362e252af088dda239fc704e39871bc1d07cce010ace9925fd9ba
