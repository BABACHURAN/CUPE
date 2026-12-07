# Alpha 6 Step 0 — scanned memory scaling sweep (2026-12-07)

Evidence: [CI run 47767240924](https://github.com/BABACHURAN/CUPE/actions/runs/47767240924). Pinned Toolbox revision 5624c662bf3d7289bf19c4ed0b282301d2525ed2. Balanced 150 DPI JPEG .75, synthetic grayscale JPEG 300 DPI input. Per-page checkpoints; desktop browser process-tree PSS sampled approximately every two seconds. Separate hosted runner for each size, single sessions, no warmups or paired trials. Not physical Android measurements.

| Pages | Input bytes | Output bytes | Wall ms | Sampled peak PSS KiB | Valid active samples | Result |
|---:|---:|---:|---:|---:|---:|---|
| 50 | 32343213 | 9327927 | 7969 | 2243355 | 4 | Complete |
| 100 | 64724204 | 18663552 | 13964 | 3947353 | 6 | Complete |
| 250 | 161752354 | 46636350 | 26920 | 9218062 | 13 | Complete |
| 500 | — | — | — | — | — | CI cancelled; logs unavailable (404), no artifact |

Earlier 500-page baseline (different run and instrumentation) crashed after last emitted embed checkpoint page 480/500, sampled peak 15330927 KiB. Do not attribute cancellation in new sweep to a browser crash or OOM. No result can be recovered for that session from accessible evidence.

## In-session 250-page curve

| Checkpoint page | PSS KiB |
|---:|---:|
| 3 | 726046 |
| 23 | 1845050 |
| 43 | 2569333 |
| 63 | 3257915 |
| 83 | 3936657 |
| 104 | 4650981 |
| 122 | 5268312 |
| 140 | 5891736 |
| 159 | 6533478 |
| 178 | 7196080 |
| 198 | 7871124 |
| 218 | 8551130 |
| 237 | 9218062 |

Observed endpoint slope (9218062-726046)/(237-3)/1024 = 35.44 MiB per additional page. Sampled active memory grows throughout the render/JPEG stages, not solely at final serialization. At 2480x3508, a single 4-byte-per-pixel decoded source image would be 33.19 MiB; proximity is suggestive, not proof of cached decoded images. Existing canvas release does not prevent growth. No heap/object attribution yet; PDF.js resource retention, decoded images, output accumulation and other allocations remain hypotheses. Proposed next diagnostic: controlled baseline versus per-page page.cleanup() (and documented safe cache cleanup variant), same input/browser settings, with output validation outside timing, memory samples aligned to checkpoints, repeated trials. No production changes.

## Raw evidence

- [50-page artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47767240924/artifacts/16036614686), input SHA-256 82bcb3c7d3fa610c967a0720f5fe35ed10498359d839834da3fd5584b8ea5906
- [100-page artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47767240924/artifacts/16036931002), input SHA-256 821fda38749430beff5ebd7334801680a8172acecaf5939ddf938e91dc9e18d1
- [250-page artifact](https://github.com/BABACHURAN/CUPE/actions/runs/47767240924/artifacts/16036277406), input SHA-256 043bf8b381970fea9efd1833ce6696b3985d96f84fec6c0724eda9cf210cf38d

Raw evidence is archived in CI, not committed; this report transcribes accessible logs. Hashes above are input fixture hashes, not report hashes. Output correctness was not independently assessed in this sweep. Phone sweep remains pending; proceed progressively only while stable. No architecture change, main/Toolbox production changes or historical tag modifications.
