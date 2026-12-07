# Integer-column optimization — desktop experiment (2026-12-07 IST)

[CI run #1](https://github.com/BABACHURAN/CUPE/actions/runs/47713386593) passed all three targeted test groups and six paired benchmark configurations. [Summary JSON](integer-desktop-2026-12-07.json) · [Full artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47713386593/artifacts/16014221855), retained until 2027-03-06.

Node 24.22.3, Ubuntu 26.04.1 hosted runner; commit `78411ccd03a2824dcfb29e8049434b9a77ee49a6`. Two warmups and ten alternating measured pairs per configuration. Synthetic shadowed seed 42. Candidate changes column arrays to Uint32 where safe, preserves Float64 fallback and threshold arithmetic.

| Size | Cooperative | Float64 median ms | Uint32 median ms | Uint32 time increase |
|---|---|---:|---:|---:|
| 1000 × 1000 | Yes | 6.67 | 7.11 | 6.5% |
| 1000 × 1000 | No (experimental) | 6.53 | 7.01 | 7.4% |
| 1500 × 2000 | Yes | 19.42 | 20.94 | 7.8% |
| 1500 × 2000 | No (experimental) | 19.72 | 20.97 | 6.3% |
| 3072 × 4080 | Yes | 85.73 | 89.92 | 4.9% |
| 3072 × 4080 | No (experimental) | 80.60 | 86.13 | 6.9% |

All 120 measured calls succeeded. Zero mismatches over 330,675,200 measured pixel comparisons. Candidate correctness tests covered clipped windows, parameter variation, overflow fallback, budget and cancellation. No guarantee of universal parity beyond tested inputs.

Scratch storage at 3072 width: 48 KiB Float64, 24 KiB Uint32. Total tracked output plus scratch: 12 MiB vs 11.9765625 MiB, a 0.1953125% reduction. Whole-browser memory was not measured. Candidate slower in all six configuration medians, including the no-yield control. Single hosted session; Android untested. No production changes.

**Decision:** retain Float64 production path, archive Uint32 as a benchmark-only experiment. Next evaluate mathematically exact threshold shortcuts with independent parity and timing tests. No claim of future speed improvement.
