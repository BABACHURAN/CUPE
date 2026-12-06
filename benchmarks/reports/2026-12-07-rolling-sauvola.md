# Rolling Sauvola benchmark — 2026-12-07 IST

## Scope and evidence

Manual Android browser benchmark reports supplied as screenshots, on the reported 4 GB test phone. Physical RAM and input hashes were not independently recorded; within each comparison the engines shared the same decoded grayscale input. Build 5 regression [run #60](https://github.com/BABACHURAN/CUPE/actions/runs/47696460310) passed. [Development PR #2](https://github.com/BABACHURAN/CUPE/pull/2).

All tests use radius 15, k=0.2, R=128. Algorithm timing includes cooperative yields but excludes decoding, preview, transfer and comparison. Allocations include tracked output and scratch only, excluding input, retained comparison outputs, decoder, browser and GC overhead. Full-frame figures for the large image are calculated, not measured. These tests do not establish a speed advantage over the actual Toolbox scanner.

## Build 5: optimized rolling vs banded

3072 × 4080 JPEG (12,533,760 pixels); 64 MiB per-engine algorithm budget; 128 MiB estimated decode budget; reference disabled. Five repetitions, alternating engine order.

![Paired processing times](assets/2026-12-07-rolling/paired-timings.svg)

| Repetition | Banded (ms) | Rolling (ms) |
|---|---:|---:|
| 1 | 495.0 | 461.4 |
| 2 | 516.6 | 433.8 |
| 3 | 480.8 | 396.3 |
| 4 | 473.9 | 392.2 |
| 5 | 488.2 | 395.0 |
| Median | 488.2 | 396.3 |

Rolling won all five paired repetitions. Median time reduction: 18.82%; speed ratio 1.23×. Zero reported mismatches across 62,668,800 pixel comparisons.

![Tracked allocation](assets/2026-12-07-rolling/tracked-allocation.svg)

| Engine | Tracked bytes | MiB |
|---|---:|---:|
| Full-frame (calculated) | 213,188,368 | 203.31 |
| Banded | 67,061,072 | 63.95 |
| Rolling | 12,582,912 | 12.00 |

Rolling scratch: 49,152 bytes (48 KiB). Reduction vs banded: 81.24%; vs calculated full-frame: 94.10%. Decode and grayscale: 442.7 ms; decode policy estimate 121,737,940 bytes.

## Build 5 vs retained Build 4 rolling

16 MiB algorithm budget; 128 MiB decode policy; full-frame reference disabled. Five paired repetitions per input.

![Controlled rolling optimization](assets/2026-12-07-rolling/rolling-optimization-paired.svg)

| Input | Build 4 samples (ms) | Build 5 samples (ms) | Median legacy / optimized (ms) |
|---|---|---|---|
| 1080 × 2408 PNG | 260.2, 244.5, 233.7, 226.9, 228.3 | 103.0, 97.5, 84.3, 81.7, 81.1 | 233.7 / 84.3 |
| 3072 × 4080 JPEG | 742.6, 856.5, 799.3, 795.8, 795.8 | 420.4, 414.8, 393.4, 395.4, 412.1 | 795.8 / 412.1 |

Median time reductions: 63.93% and 48.22%. Tracked allocations unchanged at 2,617,920 and 12,582,912 bytes respectively. Zero mismatches across 75,672,000 combined pixel comparisons.

## Build 4 baseline

1080 × 2408 sample, five repetitions each, reference enabled: rolling median 248.5 ms, banded 112.2 ms, full-frame 108.1 ms; tracked bytes 2,617,920, 16,766,064 and 44,266,704 respectively. Zero mismatches for rolling vs banded and rolling vs reference (26,006,400 comparisons). Large-image rolling-only median 796.5 ms, five runs (740.0, 833.1, 796.5, 796.2, 836.2), tracked 12,582,912 bytes; parity not measured in that session.

![Historical speed evolution](assets/2026-12-07-rolling/rolling-speed-history.svg)

Historical sessions are not controlled comparisons; use the same-session results above for speed claims.

## Interpretation and remaining validation

Optimized rolling is a promising default for the tested workload, with banded retained as an alternative. Large-image pixel parity against banded is verified in the reported session; full-frame comparison for that large image was disabled. Wider fixtures, other devices, actual peak browser RAM, offline validation of the final build and Toolbox baseline comparisons remain pending. No personal notebook image is published with these charts. No production integration.

## Build 6: streaming PNG export

User-supplied benchmark report from the reported 4 GB Android device, 3072 × 4080 JPEG processed once using optimized rolling (476 ms, 12 MiB tracked allocation). Both export methods used the same retained processed image. Streaming was exported first, then canvas; one measurement per method, not a repeated timing study. [Build 6 CI #79](https://github.com/BABACHURAN/CUPE/actions/runs/47698485575) passed.

![PNG export comparison](assets/2026-12-07-rolling/png-export-comparison.svg)

| Metric | Canvas | Streaming |
|---|---:|---:|
| Export time (ms) | 581.7 | 268.8 |
| File bytes | 1,016,539 | 283,460 |
| Decoded dimensions | 3072 × 4080 | 3072 × 4080 |
| PNG mode | RGBA | 8-bit grayscale |
| Nominal full-frame RGBA canvas | 50,135,040 bytes | Avoided |

Streaming maximum raw block: 64,533 bytes; maximum observed compressor chunk and IDAT payload: 16,384 bytes; 21 IDAT chunks. Native codec memory, retained compressed chunks and output Blob remain outside these figures. No measured whole-browser peak RAM claim.

Independent verification: original streaming PNG recovered from a user-uploaded ZIP (ZIP CRC check passed); both original PNGs verified using Pillow, decoded to RGBA, and compared with NumPy. Exactly 0 mismatched pixels out of 12,533,760. Each image has 713,456 pure black pixels, 11,820,304 pure white pixels, and all pixels fully opaque. Identical SHA-256 of decoded row-major RGBA bytes:

`013d48192a697578e41733f37b68558d75dec3ac5ac5c824d175d0c324cf7935`

File size reduction 72.12%; export time reduction 53.79% (2.16× speed ratio), observed on this one export pair. Original notebook photos and PNGs are not published. Export cancellation on the actual phone, repeated export timings, other-device and offline validation, and measured browser memory remain pending.


## Build 6: second Android device and cancellation

User supplied a Build 6 JSON screenshot (started UTC 2026-12-06T20:50:35.729Z) following the 6 GB Tecno test instructions. Device attribution follows the test sequence; the report's browser memory field is null and hardware identity is not independently verified. JPEG 3072 × 4080, encoded 2,650,836 bytes; radius 15, k=0.2, R=128; rolling-only, 64 MiB algorithm budget, 128 MiB estimated decode budget, one repetition, reference disabled. The algorithm budget differs from the earlier 4 GB session.

![PNG export across two Android devices](assets/2026-12-07-rolling/png-export-devices.svg)

| Metric | Reported 4 GB Android | Reported 6 GB Tecno |
|---|---:|---:|
| Rolling algorithm time (ms) | 476.0 | 970.1 |
| Streaming export (ms) | 268.8 | 429.8 |
| Canvas export (ms) | 581.7 | 631.6 |
| Streaming output bytes | 283,460 | 283,460 |
| Canvas output bytes | 1,016,539 | 1,016,539 |
| Tracked algorithm bytes | 12,582,912 | 12,582,912 |

Second device: decode and grayscale 491.9 ms, decode-only 169.8 ms, estimated decode working set 121,737,940 bytes, 64,533-byte maximum raw encoding block, 16,384-byte maximum observed compressor chunk and IDAT payload, 21 IDAT chunks, nominal RGBA canvas avoided 50,135,040 bytes. Streaming was 31.95% lower in export time (1.47× speed ratio) and 72.12% smaller in file size. Identical reported sizes are not independent pixel verification on the second device. One export per method per device; no whole-browser peak RAM or controlled cross-device speed claim.

User explicitly reported that cancellation works after the requested streaming export cancellation test. User subsequently confirmed that saving the PNG again after cancellation succeeded, in response to the request to retry without rerunning Sauvola. Manual export cancellation and recovery accepted. Actual peak RAM profiling and deployed offline Build 6 validation remain pending. No personal image published.


## Build 6: Android browser memory profiling (Monitor v2)

Four user-supplied JSON/CSV pairs, model 22071219CI, Android 14, system-visible RAM 3,758,992 KiB. Each session targeted 120 seconds and a 1-second interval, with actual median intervals 3.511–3.621 seconds. All 137 JSON metrics rows match CSV; all per-process PSS/RSS sums reconcile; all samples report stable matching four-process inventories, complete coverage and zero collection errors. Thermal severity 0 throughout. Monitor v1 main-process results are not comparable.

Planned test protocol: same 12.53 MP notebook fixture, idle 0–15 s, workload 15–75 s, recovery thereafter. Engine sessions: 64 MiB algorithm budget, five repetitions per invocation, repeated invocations; export sessions: process once before monitoring and request ten exports without rerunning Sauvola. Exact workload start/stop events, processing repetitions and export completion counts were not independently logged or confirmed. The windows below are defined by sample start timestamp, not verified active computation. Sessions were sequential, not randomized; battery and initial temperatures differed.

![Engine PSS time series](assets/2026-12-07-rolling/android-engine-pss.svg)

| Metric | Rolling | Banded | Streaming PNG | Canvas PNG |
|---|---:|---:|---:|---:|
| Complete samples | 35/35 | 34/34 | 34/34 | 34/34 |
| Workload-window samples | 17 | 16 | 17 | 17 |
| Idle median PSS (MiB) | 331.92 | 333.80 | 338.16 | 341.59 |
| Workload median PSS (MiB) | 487.19 | 521.69 | 397.02 | 438.45 |
| Workload median minus idle median (MiB) | 155.27 | 187.89 | 58.86 | 96.87 |
| Maximum sampled PSS (MiB) | 526.57 | 536.81 | 442.93 | 691.64 |
| Maximum sampled summed RSS (MiB) | 667.15 | 677.07 | 591.16 | 916.23 |
| Last sampled PSS (MiB) | 386.28 | 343.63 | 369.73 | 423.04 |
| Minimum system available memory (MiB) | 953.59 | 971.50 | 1119.24 | 825.04 |
| Median sampling interval (s) | 3.511 | 3.621 | 3.571 | 3.582 |
| Battery (%) | 19 | 19 | 18 | 17 |
| Initial CPU sensor (°C) | 38.270 | 38.988 | 37.811 | 44.537 |
| Maximum CPU sensor (°C) | 46.356 | 49.796 | 47.320 | 49.139 |

Rolling versus banded: 6.61% lower workload median PSS and 17.36% lower baseline-adjusted workload median. Maximum sampled PSS 1.91% lower, while final PSS was higher. No leak conclusion.

![Export PSS time series](assets/2026-12-07-rolling/android-export-pss.svg)

Streaming versus canvas: 35.96% lower maximum sampled PSS (248.70 MiB difference), 9.45% lower workload median PSS, 39.24% lower baseline-adjusted workload median and 35.48% lower maximum sampled summed RSS. These are observed session differences, not isolated per-export allocation measurements or guaranteed instantaneous peaks. Native/browser memory and GC behavior, other browser activity, workload timing and device conditions can affect results. RSS double-counts shared pages; PSS is preferred. A short session cannot establish leak freedom or performance on 2 GB hardware. No production Toolbox baseline is measured.

Manual PNG cancellation and recovery have been reported successful. Local secure-context offline validation is recorded below; public GitHub Pages HTTPS smoke test remains pending.


## Build 6: offline Android smoke test (local secure context)

On 2026-12-07 IST (report start 2026-12-06T21:49:58.057Z), the user tested Image Lab through USB ADB reverse forwarding to the laptop's local HTTP server. Following the loopback troubleshooting instructions, the user supplied a processed notebook PNG and Build 6 JSON report, then explicitly confirmed that the Python server was stopped, airplane mode was enabled and Image Lab had been refreshed before processing. This is a user-confirmed offline smoke test, not an independently instrumented network trace. The cache status itself was not captured in a final screenshot.

| Metric | Result |
|---|---:|
| Input dimensions | 3072 × 4080 |
| Engine | Rolling |
| Algorithm time (one run) | 461.1 ms |
| Decode and grayscale | 433.2 ms |
| Decode only | 139.5 ms |
| Tracked algorithm bytes | 12,582,912 |
| Algorithm budget | 64 MiB |
| Estimated decode budget | 128 MiB |
| Reference | Disabled |

Local image processing, PNG output and JSON export were demonstrated. The shared image is not the original full-resolution export and the JSON contains no encoder statistics; exact PNG export method, dimensions and pixel parity were therefore not independently established in this offline session. Prior independent full-resolution PNG parity remains separate evidence. No notebook image or raw personal report is published here.

Release readiness: local offline smoke test accepted on user confirmation. Public GitHub Pages HTTPS cache installation, offline reload and streaming PNG export should be checked after deployment. PR #2 remains unmerged pending explicit release approval.
