# Third-party notices

This is a preliminary register for the foundation planning phase, not a completed dependency audit. Before adding or distributing any third-party library, model, font, asset or baseline implementation, record its name, version, upstream URL, license and required notices here and include any required license texts. Do not assume all dependencies are MIT licensed.

## Research and benchmark references

- Chungkwong Chan (2019), *Memory-efficient and fast implementation of local adaptive binarization methods*, arXiv:1905.13038. https://arxiv.org/abs/1905.13038 — research reference for memory-efficient local binarization, not a bundled dependency.
- Brandon M. Petty / Doxa contributors, Doxa, pinned revision `f95c0c04a49287d17f53c7582162ef6278309b6f`, CC0-1.0. https://github.com/brandonmpetty/Doxa/tree/f95c0c04a49287d17f53c7582162ef6278309b6f — benchmark-only WASM comparator, no production dependency. The benchmark package retains the upstream LICENSE and binary provenance. https://github.com/brandonmpetty/Doxa/blob/f95c0c04a49287d17f53c7582162ef6278309b6f/LICENSE

## Bundled dependencies

- MuPDF 1.26.12 (Artifex Software, Inc. and contributors), AGPL-3.0-or-later — bundled only in `labs/android-engine-b7/` (Build 7 PDF Compression Lab), with its own LICENSE, NOTICE.txt and corresponding source in that folder. The Build 7 lab and engine are distributed under AGPL-3.0-or-later. The rest of CUPE is MIT (see root LICENSE). Shipping the Build 7 engine inside another product (for example Chirag's Toolbox) carries AGPL obligations for that combined work; a commercial MuPDF licence from Artifex is the alternative. This register is not legal advice.
