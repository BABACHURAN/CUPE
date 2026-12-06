# Banded Sauvola — Android image benchmark, 2026-12-07 IST

Source: user-supplied screenshots of Image Lab build 1 JSON reports. Device attribution is inferred from the testing sequence (4 GB device A and 6 GB Tecno device B); the browser reports 4 GiB for both and does not independently establish physical RAM. Raw JSON and input image hashes were not supplied.

## Configuration

1080 × 2408 (2,600,640 pixels), radius 15 (31 × 31 window), k=0.2, R=128. Banded budget 16 MiB; comparison budget 64 MiB. Four bands, planned height 788 rows. Full-frame and banded paths share a calculation kernel; independent direct-window oracle tests are in the automated suite.

| Metric | Device A (reported 4 GB) | Device B (assumed Tecno 6 GB) |
|---|---:|---:|
| Repetitions with comparison | 1 | 5 |
| Banded median ms | 130.3 | 261.7 |
| Reference median ms | 108.0 | 239.3 |
| Decode and grayscale ms | 173.3 | 243.6 |
| Total mismatched pixels | 0 | 0 |
| Banded tracked bytes | 16,766,064 | 16,766,064 |
| Reference tracked bytes | 44,266,704 | 44,266,704 |
| Battery at screenshot | 13% | 79% |

Tracked allocation reduction: 62.1249% (27,500,640 bytes, approximately 26.23 MiB). Median time overhead: 20.65% in the single-run session; 9.36% in the five-run session.

Device B paired samples in ms (execution order alternates):
- Banded: 271.5, 271.9, 244.1, 261.7, 259.7
- Reference: 239.3, 266.3, 235.5, 245.9, 239.1

Additional unpaired sessions attributed to device B:
- 64 MiB budget, one band, reference disabled: 271.8, 235.7, 314.0, 241.7, 320.6 ms; median 271.8 ms.
- 16 MiB budget, reference disabled: 246.0, 226.8, 253.2, 256.2, 263.2 ms; median 253.2 ms.
- 16 MiB repeat, reference disabled: 272.1, 234.0, 256.0, 256.3, 257.4 ms; median 256.3 ms.

## Interpretation

Zero mismatches across six paired runs (15,603,840 pixel comparisons, not distinct pixels). Results support exact parity on the tested input(s) and lower explicitly tracked algorithm allocations. No evidence yet of general visual scanning quality, total browser peak RAM savings, or improvement over the actual Toolbox scanner. Input identity across devices is not hash-verified. Timings exclude decoding, transfer, preview and comparison; include band yields. Tracked allocations exclude input, retained comparison outputs, browser and GC overhead. Device conditions differ; do not use these data as a controlled hardware ranking. The current image lab rejects inputs exceeding 12,000,000 decoded pixels. The limit is checked after decoding, so it is not a pre-decode memory guarantee.

## Release gate

CI run [#11](https://github.com/BABACHURAN/CUPE/actions/runs/47687225736) passed for the image lab integration commit. User confirmed access to the deployed lab and exported benchmark reports. Offline reload, PNG export, large-image handling, true lazy/region decoding, whole-browser profiling, additional document fixtures and Toolbox baseline comparisons remain unverified. Suitable for an experimental alpha, not a stable release. Toolbox remains unchanged.
