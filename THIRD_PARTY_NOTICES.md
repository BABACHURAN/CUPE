# Third-party notices

This is a preliminary register for the foundation planning phase, not a completed dependency audit. Before adding or distributing any third-party library, model, font, asset or baseline implementation, record its name, version, upstream URL, license and required notices here and include any required license texts. Do not assume all dependencies are MIT licensed.

## Research and benchmark references

- Chungkwong Chan (2019), *Memory-efficient and fast implementation of local adaptive binarization methods*, arXiv:1905.13038. https://arxiv.org/abs/1905.13038 — research reference for memory-efficient local binarization, not a bundled dependency.
- Brandon M. Petty / Doxa contributors, Doxa, pinned revision `f95c0c04a49287d17f53c7582162ef6278309b6f`, CC0-1.0. https://github.com/brandonmpetty/Doxa/tree/f95c0c04a49287d17f53c7582162ef6278309b6f — benchmark-only WASM comparator, no production dependency. The benchmark package retains the upstream LICENSE and binary provenance. https://github.com/brandonmpetty/Doxa/blob/f95c0c04a49287d17f53c7582162ef6278309b6f/LICENSE
- Jay Berkenbilt / QPDF contributors, QPDF 12.2.0 (`qpdf.js` SHA-256 `c0e8fe62e0c3385dd8cb5d6b613f74d87a4138a3a3343e2add45a067a14d0884`, `qpdf.wasm` SHA-256 `69a17eecb26ef73e6b853487500802b18523c7b453382de0063bb2d387edb6bd`), Apache-2.0. https://github.com/qpdf/qpdf — pinned Emscripten WebAssembly build fetched at lab setup time with SHA-256 verification from `BABACHURAN/chirags-toolbox` (`5624c662bf3d7289bf19c4ed0b282301d2525ed2`). Not bundled directly in the MIT-licensed CUPE source tree.
