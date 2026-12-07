# CUPE vs Doxa — initial desktop results (2026-12-07 IST)

[CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47708658311) passed. [Saved JSON summary](doxa-desktop-2026-12-07.json) contains all 60 measured pairs and parity counts from the CI log. [Full artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47708658311/artifacts/16012341438) contains the complete reports including warmups and quality metrics; expires 2027-03-06.

Node v24.22.3, Linux x64, AMD EPYC 9V45 96-Core Processor, 4 logical cores, 16759431168 bytes total RAM. One hosted CI session; synthetic shadowed fixture seed 42 per resolution. Two warmups and ten alternating measured pairs per configuration. Verified Doxa binary reused from compatibility workflow.

| Dimensions | CUPE schedule | CUPE median ms | Doxa median ms | Doxa speed ratio | Mismatches |
|---|---|---:|---:|---:|---:|
| 1000 × 1000 | Production | 6.22 | 4.06 | 1.53× | 0 |
| 1000 × 1000 | No-yield | 6.00 | 3.86 | 1.55× | 0 |
| 1500 × 2000 | Production | 18.54 | 11.81 | 1.57× | 0 |
| 1500 × 2000 | No-yield | 18.48 | 11.76 | 1.57× | 0 |
| 3072 × 4080 | Production | 77.67 | 47.65 | 1.63× | 0 |
| 3072 × 4080 | No-yield | 76.86 | 48.34 | 1.59× | 0 |

Doxa was faster in every measured pair (60/60), including CUPE's experimental non-yield control. Across 330,675,200 measured pixel pairs there were zero mismatches; no claim of universal parity. All 120 measured engine calls completed without errors. Doxa's speed advantage here persists without intermediate CUPE yields, but fixed configuration order, different runtimes and one hosted session limit causal interpretation.

No physical memory, cold-start comparative, browser or Android measurements were collected. Doxa is synchronous; CUPE's default supports cooperative progress/cancellation, so responsiveness is a distinct metric. No claims about mobile performance, whole-browser RAM or production superiority. Next: browser worker harness and actual-device paired testing. Main and Toolbox unchanged.
