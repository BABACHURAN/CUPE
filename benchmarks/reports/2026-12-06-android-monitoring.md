# Android monitoring — 2026-12-06

Two user-supplied ADB collections, nominal 2-second sampling. Values recalculated from the JSON metrics; units binary. No synchronized task timestamps or complete browser-process coverage.

| Metric | 4 GB device | 6 GB Tecno |
|---|---:|---:|
| Model | 22071219CI | TECNO CG7 |
| Platform / Android | MT6789 / 14 | MT6768 / 11 |
| Samples | 40 | 60 |
| Last sample (s) | 78.017 | 118.033 |
| Mean available RAM (GiB) | 1.032 | 2.174 |
| Mean sampled Chrome PSS (MiB) | 219.02 | 238.61 |
| Max sampled Chrome PSS (MiB) | 280.37 | 241.56 |
| Initial / final PSS (MiB) | 171.00 / 193.59 | 239.80 / 238.34 |
| Mean system CPU (%) | 25.02 | 9.20 |
| Max sampled system CPU (%) | 77.90 | 29.10 |
| Mean CPU temperature (C) | 41.36 | 35.13 |
| Max CPU temperature (C) | 47.47 | 45.30 |
| Thermal severity | 0 throughout | 0 throughout |
| Battery (%) | 11 | 78 |
| Collector errors | 0 | 0 |

Both sessions reported external power. The 4 GB collection ended earlier than its configured 120-second duration. Only one Chrome process was reported per sample; isolated renderer processes may be missing. CPU is system-wide. Sampling can miss peaks, and the different conditions prevent controlled speed or memory rankings. No claim of leak freedom or Toolbox improvement. Raw user reports are not published. Collector operational on both phones.
