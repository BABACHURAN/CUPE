# CBS Build 5 — block streaming results

[CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47734446478) passed Node 22/24 and Chrome lab validation. Source revision 11b02d7ca7847b4995d99387f3594ce74cc117fb. Results derived from CI log summaries; artifact bytes not independently inspected. Node 24 logged 1500 reference cases, 1221600 exact pixel comparisons, zero mismatches; independent zlib/CRC, budget, cancellation, ownership and malformed block tests passed.

## Balanced Linux Chrome pipeline benchmarks

Six warmup and twelve measured rounds per session; all six execution permutations balanced. Seed 42, identical input and params. Timing excludes fixture creation and decoded verification. Medians and IQR in ms; ratios are median paired baseline/candidate timings.

| Size | Fixture | Offset | 4A+PNG median | 4E median | 5 median | 5 IQR | 4A/5 | 4E/5 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1000x1000 | shadowed | 0 | 10.20 | 10.20 | 10.05 | 0.53 | 1.0000 | 1.0303 |
| 1500x2000 | shadowed | 1 | 29.20 | 28.90 | 28.55 | 1.57 | 1.0088 | 1.0194 |
| 3072x4080 | shadowed | 0 | 122.25 | 142.35 | 125.00 | 16.35 | 0.9823 | 1.1140 |
| 3072x4080 | shadowed | 3 | 119.40 | 141.90 | 124.00 | 4.50 | 0.9690 | 1.1446 |
| 1500x2000 | noise | 2 | 221.45 | 239.30 | 241.00 | 4.42 | 0.9192 | 0.9931 |
| 1500x2000 | uniform | 4 | 27.80 | 29.35 | 26.00 | 1.10 | 1.0337 | 1.0480 |

Measured decoded pixel comparisons: 841620480; zero mismatches.

| Dimensions | 4A+PNG tracked bytes | 4E tracked bytes | 5 tracked bytes |
|---|---:|---:|---:|
| 1000x1000 | 1065065 | 82065 | 81065 |
| 1500x2000 | 3064543 | 90043 | 88543 |
| 3072x4080 | 12598293 | 116757 | 113685 |

At 12.53 MP, Build 5 achieves 11.40–14.46% higher paired throughput than 4E and 1.77–3.10% lower paired throughput than 4A+PNG. Explicit tracked allocation reduction vs 4A+PNG is 99.0976%. Noise session remains slower than 4A and near 4E. First large session Build 5 IQR 16.35 ms warrants further testing. Absolute timings from other CI runs are not directly comparable. Block generation and scheduling were changed together; causality is not isolated. Tracked bytes count one staging block and column scratch, excluding input, retained compressed output, stream queues and native overhead. No physical RAM claim.

## Decision
Retain Build 5 as the leading experimental streaming candidate and 4A as baseline. Android target <400 ms on 12.53 MP remains unverified. Test same-session 1 MP and 12.53 MP shadowed images, then other content and physical RAM. No production changes, no release promotion. Lab passed local headless Chrome checks; external preview not independently verified.
