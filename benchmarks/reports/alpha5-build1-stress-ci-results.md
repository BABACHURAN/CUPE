# Alpha 5 Build 1 — cloud multipage stress correctness

[Successful CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47759636943), revision `8ec72d6fb688fae9d51e51356804f039bba2c402`. Frozen writer and P32 scanner/encoder hashes verified. Node 24. Deterministic binary fixtures with varying dimensions 257+i by 129+(i mod 7), page DPI cycling 150/200/300. Distinct page patterns and widths identify ordering errors. PDF fully materialized before parser verification. Poppler independently extracted every page image; Pillow checked exact grayscale samples against the mathematical fixture. The PDF parser also checked page geometry, predictor and binary stream format. The writer rejected 101 pages.

| Pages | PDF bytes | Compared pixels per method | Mismatches |
|---:|---:|---:|---:|
| 10 | 6642 | 343620 | 0 |
| 30 | 19510 | 1073825 | 0 |
| 50 | 32567 | 1857178 | 0 |
| 100 | 65356 | 4044415 | 0 |

Total 7,319,038 repeated pixel comparisons per method. All stress cases passed; correctness and regression CI also passed. These are small synthetic fixtures, not 100 full-resolution Android camera photos, not a physical RAM test, and not a full page-rendering test. The earlier two-page Poppler raster validation is separate. Mobile validation lab packaging succeeded in [run 47759660332](https://github.com/BABACHURAN/CUPE/actions/runs/47759660332); actual browser execution and visual real-photo review remain pending.
