# Build 4B threshold bypass — rejected, 2026-12-07

[CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47726725461) passed Node 22/24 and Chrome; [raw artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47726725461/artifacts/16019368431). Results derived from CI log summaries, not independent artifact inspection. Candidate blob 1521947a301153fd7a672125be3fa86bb9f4b472; frozen 4A cd243092f95c59c65e2abba01eaff81159f10582.

Changes: upper threshold shortcut for R>=128, strict 1e-8 margin, deferred second moment/variance until after early classification. These changes were bundled, so individual effects and JIT causality are not established.

## Balanced Chrome worker results
8 warmup, 16 measured rounds per session; synthetic shadowed seed 42, identical parameters, no memory sampling.

| Dimensions | Offset | B4A ms | B2.1 ms | B3 ms | B4B ms | Paired B4A/B4B throughput ratio |
|---|---:|---:|---:|---:|---:|---:|
| 1000×1000 | 0 | 4.85 | 4.90 | 5.00 | 6.35 | 0.7638 |
| 1000×1000 | 1 | 4.80 | 4.90 | 5.00 | 6.35 | 0.7619 |
| 1500×2000 | 0 | 14.65 | 14.75 | 14.90 | 21.10 | 0.6876 |
| 1500×2000 | 1 | 14.40 | 14.60 | 14.90 | 21.15 | 0.6785 |
| 3072×4080 | 0 | 65.10 | 67.15 | 66.55 | 115.50 | 0.5614 |
| 3072×4080 | 1 | 66.55 | 67.80 | 68.20 | 118.10 | 0.5644 |

Measured comparisons: 1587240960; mismatches: 0. Tracked allocation unchanged.

## Isolated workers (same browser, 12.53 MP)
| Engine | Repeat | First operation ms | Warm median ms | IQR ms |
|---|---:|---:|---:|---:|
| build4a | 1 | 77.90 | 65.45 | 2.30 |
| build21 | 1 | 81.20 | 66.60 | 2.42 |
| build3 | 1 | 81.70 | 66.00 | 0.75 |
| build4b | 1 | 126.10 | 118.85 | 0.53 |
| build4b | 2 | 124.50 | 114.25 | 2.28 |
| build3 | 2 | 71.50 | 65.30 | 0.55 |
| build21 | 2 | 76.10 | 65.05 | 1.00 |
| build4a | 2 | 77.30 | 63.80 | 0.77 |

## Decision
Reject 4B for promotion: balanced paired throughput loss vs 4A approximately 23.6–43.9%, and isolated warm and first-operation results also regress. Keep 4A as experimental leader. Absolute timings between CI runs are not directly comparable; use same-session ratios. No physical memory or Android claim. Next research should isolate deferred variance and upper threshold shortcut, or pursue bounded pipeline/algorithm changes independently. No changes to main or Toolbox.
