# CBS Build 5 — Android benchmark results, 2026-12-07

Seven user-uploaded CBS-5-BLOCK-1 reports read in full; medians and inclusive quartile IQR recomputed from measured samples and checked against reported summaries. All reports complete, measured round counts and parity counts verified. Chrome 158 mobile, browser-reported deviceMemory 4 GiB, 8 logical CPUs. Synthetic seed 42, radius 15, k .2, R 128, 64 MiB budget. All six execution permutations represented in measured rounds; no samples discarded. This is not a physical RAM measurement or an actual camera-to-PDF benchmark.

## Timing results

| Session | Fixture | Warmup / measured | Offset | 4A+PNG median / IQR ms | 4E median / IQR ms | 5 median / IQR ms | Paired 4A/5 | Paired 4E/5 | 5 wins vs 4A / 4E |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 12.53 MP shadowed | 6/12 | 0 | 392.50 / 6.175 | 502.50 / 4.775 | 435.25 / 9.525 | .90459 | 1.15860 | 0/12; 12/12 |
| 2 | 1 MP shadowed | 6/12 | 0 | 31.05 / 1.775 | 32.80 / 3.325 | 32.70 / 2.725 | .97074 | 1.03686 | 3/12; 8/12 |
| 3 | 3 MP document | 6/12 | 0 | 90.65 / 9.725 | 104.60 / 19.500 | 88.10 / 11.100 | .99481 | 1.09813 | 6/12; 10/12 |
| 4 | 3 MP shadowed | 6/12 | 0 | 91.45 / 5.875 | 98.25 / 14.175 | 88.80 / 12.225 | 1.01646 | 1.11336 | 7/12; 7/12 |
| 5 | 3 MP shadowed | 12/24 | 0 | 89.40 / 8.325 | 95.60 / 19.250 | 88.20 / 13.050 | 1.01307 | 1.07771 | 13/24; 16/24 |
| 6 | 3 MP shadowed | 12/24 | 1 | 89.00 / 6.000 | 96.55 / 19.525 | 89.15 / 12.975 | .98331 | 1.08034 | 11/24; 18/24 |
| 7 | 12.53 MP shadowed | 12/24 | 1 | 390.20 / 4.850 | 505.30 / 11.950 | 434.60 / 12.375 | .89877 | 1.16321 | 0/24; 24/24 |

Wins are strict; session 5 has one tie vs 4A. Paired ratios are median of individual baseline/candidate time ratios, not ratio of medians. At 12.53 MP, 5 wins all 36 measured pairs vs 4E, loses all vs 4A, throughput gain vs 4E 15.86–16.32%; extended session median latency 44.4 ms above 4A. No large-image Build 5 measurement under 400 ms (minimum 422.4 ms and 431.4 ms in the two sessions). Median latency would need to fall another 7.96% from 434.6 ms to 400 ms. 3 MP median times near 4A, but paired evidence mixed and IQR generally larger for 5. No claim of a statistically significant speed win vs 4A.

## Allocation and parity

| Dimensions | 4A+PNG tracked bytes | 4E tracked bytes | 5 tracked bytes | PNG bytes (all engines) |
|---|---:|---:|---:|---:|
| 1000×1000 | 1065065 | 82065 | 81065 | 8040 |
| 1500×2000 | 3064543 | 90043 | 88543 | 21278 |
| 3072×4080 | 12598293 | 116757 | 113685 | 66407 |

All raw samples have the above tracked allocations and sizes. At 12.53 MP, 99.0976% reduction vs 4A, 111.02 KiB tracked. One staging block plus column scratch charged; full grayscale input, retained PNG, stream queues, native/GC overhead and physical memory excluded. Equal sizes and decoded parity are not proof of compressed byte identity.

120 measured rounds / 360 pipeline executions, 1,358,430,720 measured decoded comparisons, 2,037,646,080 including warmup; zero mismatches. Synthetic document and shadowed 3 MP fixtures differ in input SHA but produce equal reported output sizes; no claim of cross-fixture output identity.

## Decision

Build 5 remains the leading experimental streaming candidate. Keep 4A+PNG as speed-first baseline. Do not promote to production yet: sub-400 ms Android target missed, physical memory saving unmeasured, 2 GB and actual scan validation pending. Next controlled experiment: compare scheduler slice 16/32 ms while keeping block geometry and pixel kernel fixed; instrument yield count and timer wait separately from uninstrumented timings. Evaluate compression/backpressure cost if scheduling cannot close the gap. No change to main or Toolbox. Further tests should include different fixtures and actual scan inputs.

## Provenance

Raw user-supplied JSON in chat, not archived in repository. SHA-256 of file bytes, in upload order:

- cupe-build5-pipeline-shadowed-3072x4080-1796609928279.json: 2c2dd4eb55afaf6f397d37b5e4efe7dff1f97eb482a9bd7c1f6534940618f4d7
- cupe-build5-pipeline-shadowed-1000x1000-1796610043616.json: 1cf8a5e728454f976a9166af049343d6d40da947091998b049cc6334875a85d0
- cupe-build5-pipeline-document-1500x2000-1796610063937.json: 7dde4dfaf8fc0638fe37ea63d659e5731b994cbb2d39d9e0e7062f2e501a6b76
- cupe-build5-pipeline-shadowed-1500x2000-1796610080903.json: ab9b9328f7d75f064e964c2490daffc3820263849f641e263000a20a74a155b3
- cupe-build5-pipeline-shadowed-1500x2000-1796610135600.json: bfe66292c175ae243dc0822e7fe40603f511e29c5f6788c7495f70f3c538b7dc
- cupe-build5-pipeline-shadowed-1500x2000-1796610160866.json: b18363c923929e037491bccd693a66d4ad5ccc9871d2d29e9e72299f54ce7077
- cupe-build5-pipeline-shadowed-3072x4080-1796610232976.json: 10782c6e53d10e77db3194cea820c4ecbe1f7e63bb70c4a071f2dc122208eebb
