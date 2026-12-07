# Alpha 6 ABP physical Android staged benchmark — 2026-12-07

Source: eight user-supplied alpha6-phone-compression-v1 JSON reports, generated 19:15:26–19:21:45 UTC, 7 Dec 2026 (8 Dec IST). The reports were read in full, JSON parsed and contiguous batch ranges and changed image totals checked. Device hint 4 GiB, 8 logical cores, mobile Chrome 158. No Android PSS or thermal measurement. Single phone, one session per variant per size in fixed order (direct then ABP on small fixtures, zero then cooldown on large fixtures); not randomized or repeated medians. Earlier 20 MB smoke is separate. Source fixture deterministic 2660x3760 grayscale line/noise raw streams; differs in pixels from desktop fixture, so compression ratios and timing comparisons across the two are not controlled.

| Pages | Variant | Source bytes | Output bytes | Wall ms | Batches | Retained replacement bytes |
|---:|---|---:|---:|---:|---:|---:|
| 2 | direct | 20004333 | 8820611 | 2836.5 | 0 | 8819441 |
| 2 | ABP zero | 20004333 | 8820611 | 2484 | 1 | 8819441 |
| 5 | direct | 50010486 | 22050385 | 6460.6 | 0 | 22047804 |
| 5 | ABP zero | 50010486 | 22050385 | 10334.5 | 2 | 13228774 |
| 10 | ABP zero | 100020743 | 44101665 | 16442.5 | 4 | 13229251 |
| 10 | ABP 1s | 100020743 | 44101665 | 25132.5 | 4 | 13229251 |
| 20 | ABP zero | 200041253 | 88203934 | 41121.2 | 7 | 13229475 |
| 20 | ABP 1s | 200041253 | 88203934 | 50661.3 | 7 | 13229475 |
| 50 | ABP zero | 500102891 | 220513812 | 104089.4 | 17 | 13230211 |
| 50 | ABP 1s | 500102891 | 220513812 | 142952.1 | 17 | 13230211 |

All 8 sessions complete, 10 engine executions, 174 reported exact raw-image verifications (167 ABP and 7 direct, including repeated inputs), 59 completed ABP batches. Every ABP output cleanup and fixture cleanup true. All batch ranges contiguous; no reported errors. Matching output sizes across variants are not independent proof of byte identity or valid document rendering. Internal exact pixel stream verification reported by engine; no independent two-renderer validation of phone outputs, which were deleted after runs. Previous desktop parity tests apply only to those desktop outputs. Page heap values uniformly 10,000,000 bytes; not usable as whole-browser PSS or proof of constant RAM. At 500 MB the peak retained replacement payload counter is 12.617 MiB, not peak process RAM. 55.906% reduction. No-cooldown 500 MB entire lab wall time 111.216 s including fixture creation and cleanup; cooldown 152.640 s. 

Cooldown results: 100 MB +8.69 s (+52.85%), 200 MB +9.54 s (+23.20%), 500 MB +38.86 s (+37.34%). Explicit waits are 3, 6, 16 seconds respectively; the remaining differences may reflect CPU scheduling, thermal conditions or other uncontrolled factors. No thermal measurements. In the zero-wait 500 MB run, first 9 batch durations 3.865–5.862 s, later full batches commonly 6.856–8.767 s. Do not infer confirmed throttling. 50 MB direct retained 21.03 MiB vs ABP 12.62 MiB (40.0% reduction), direct faster. Direct is deliberately not run above its safe admission cap. Keep cooldown optional and default zero for future research; do not change production caps. Next: replicate on 2/4 GiB devices with OS PSS, thermal and cancel/recovery tests; add direct-to-OPFS single-worker comparison, predictor A/B and real scanned JPEG inputs only after supported parser/codec validation. No need to push this phone further tonight.

## Evidence hashes (SHA-256 of original uploaded JSON bytes)
Raw files retained in conversation; no personal device strings or raw reports published.
- 1796670936571: ab57494f916c3499a09d57fb4c5d72b6123146a8b76d4cdfd4a75cfc38588631
- 1796670963254: 7efa42bd7ef0135ca9d10274a968f492ef8158e7ea88e31216cdff74ba5fb6e9
- 1796670994828: be179a02272e275e7841477c9c69ce477c5505e38ee3497fd487a22d7d12f076
- 1796671028384: d0c8a6c0310e8548ef606e36f7b096e9c1b7238898ed4ca82dcf08fd6ffd027f
- 1796671109710: c9085f9c86e073fb4e3709c55f7baeca875c06c9f5e303fc40eede118c458e3a
- 1796671172470: 0d459a7a247092c61fde64360791a594c961cc6966c31c89bd47a296159e9ec6
- 1796671297709: 5f4445bb13642ededb1e76c1cf626d01f124c45cc96da4ea51bc5db473f0d307
- 1796671461440: be6219294f89d39a6f75fdda2a5aec5663e5aabf5df7e50cde859ece4a0d3492
