# Third-party notices

This is a preliminary register for the foundation planning phase, not a completed dependency audit. Before adding or distributing any third-party library, model, font, asset or baseline implementation, record its name, version, upstream URL, license and required notices here and include any required license texts. Do not assume all dependencies are MIT licensed.

## Research and benchmark references

- Chungkwong Chan (2019), *Memory-efficient and fast implementation of local adaptive binarization methods*, arXiv:1905.13038. https://arxiv.org/abs/1905.13038 — research reference for memory-efficient local binarization, not a bundled dependency.
- Brandon M. Petty / Doxa contributors, Doxa, pinned revision `f95c0c04a49287d17f53c7582162ef6278309b6f`, CC0-1.0. https://github.com/brandonmpetty/Doxa/tree/f95c0c04a49287d17f53c7582162ef6278309b6f — benchmark-only WASM comparator, no production dependency. The benchmark package retains the upstream LICENSE and binary provenance. https://github.com/brandonmpetty/Doxa/blob/f95c0c04a49287d17f53c7582162ef6278309b6f/LICENSE

## Alpha 6 Step 0 research-only tools

No new CUPE production dependency. The baseline lab fetches the existing Toolbox assets at revision 5624c662bf3d7289bf19c4ed0b282301d2525ed2 and verifies Git blob hashes. The [pinned Toolbox dependency inventory](https://github.com/BABACHURAN/chirags-toolbox/blob/5624c662bf3d7289bf19c4ed0b282301d2525ed2/docs/DEPENDENCIES.md) identifies pdf-lib 1.17.1 (MIT) and PDF.js 6.5.438 (Apache-2.0), including its worker. Upstream projects: https://github.com/Hopding/pdf-lib and https://github.com/mozilla/pdf.js. These bundles are downloaded for testing, not committed to CUPE or included in a release ZIP. The exact bundled/transitive notices and license texts still require audit before redistribution.

Development-only fixture generation uses Pillow 11.3.0 (HPND license, upstream https://github.com/python-pillow/Pillow). Desktop automation uses the pinned Toolbox package-lock.json Playwright dependency (Apache-2.0, upstream https://github.com/microsoft/playwright), with its locally installed Chromium build; browser components retain their upstream notices. CI uses system qpdf (Apache-2.0, https://github.com/qpdf/qpdf) and Poppler utilities (GPL-2.0-or-later, https://poppler.freedesktop.org/) as separate command-line tools, not linked or shipped with CUPE. System package versions will be recorded for formal comparisons. MuPDF and Ghostscript are not bundled or used in Step 0; any later external benchmark use requires version/license verification. This register is a research inventory, not a completed redistribution audit.

## Alpha 6 input-transfer diagnostic — independent validation tools

External development-only validators: MuPDF `mutool` (AGPL-3.0 or commercial licensing; https://mupdf.com/licensing/), invoked as a separate CLI executable, and pypdfium2 4.30.0 (Apache-2.0 OR BSD-3-Clause bindings, PDFium BSD-style license plus upstream component notices; https://pypi.org/project/pypdfium2/4.30.0/). These validate exact 100 DPI output pixels, are not linked into browser code, and are not redistributed by CUPE. CI records actual installed validator versions. No new runtime dependency. Exact third-party redistribution audit remains a stable-release gate.

## Alpha 6 source quality assessment

Research-only Python metrics: NumPy 2.2.6 (BSD-3-Clause, https://numpy.org/doc/stable/license.html) and scikit-image 0.25.2 (BSD-3-Clause, https://scikit-image.org/docs/stable/license.html). CI records the complete resolved Python package inventory; transitive license review remains required before redistribution. Not shipped in CUPE, no new runtime dependency.
