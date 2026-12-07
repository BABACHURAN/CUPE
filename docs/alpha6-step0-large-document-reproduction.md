# Alpha 6 revised Step 0 — large-document baseline reproduction

Status: reproduction infrastructure, not new compression implementation. Preserve Build 1 and Build 2A as historical research. Alpha 4/5 release tags, main and Toolbox production untouched.

## Source and hypotheses

Pinned Toolbox revision 5624c662bf3d7289bf19c4ed0b282301d2525ed2, tool-pdf-tools.js lines 111–205. Balanced loads a whole Uint8Array, slices it for PDF.js, renders sequentially to canvas, JPEG-encodes and retains embedded output images in a pdf-lib document until final save. Light loads/reserializes a complete document. Potential pressure points are input duplication, PDF.js parsing/caches, canvas/image decode, accumulated output, and final serialization. These are hypotheses: a reported 500-page failure has not yet been independently reproduced. Do not attribute failure to pdf-lib or OOM without evidence.

## Controlled corpus

Generate locally/CI; no PDF files committed. Synthetic 300 DPI grayscale JPEG pages (2480×3508, unique page number and deterministic textures), text/vector, mixed with periodic rotation, packed 1-bit Flate/Predictor 15, qpdf AES-256 encrypted, truncated, and a strictly bounded high-expansion 4 MiB content stream. This last fixture is deliberately capped, not an unrestricted decompression bomb. SHA-256 manifest for each generated file; Pillow version pinned for CI; qpdf encryption randomness means encrypted hashes can differ per generation. Synthetic documents do not establish real-world generality.

## Desktop first

Run .github/workflows/alpha6-step0.yml (2-page smoke and 500-page matrix). The diagnostic lab extracts the exact pinned rasterizePdf function and adds stage probes; minimal loader/cleanup mirrors Toolbox, not the full UI. Pinned PDF library and PDF.js module/worker blob hashes verified. Fixed-order single sessions for Balanced on scan/vector/mixed; no benchmark medians or paired comparison. Linux browser-process-tree sampled PSS only when all enumerated processes can be read. JSON captures completion, errors, latest checkpoints, sample data, fixture hashes, browser/hardware. A timeout or crash is not itself proof of OOM. Verify any reported failure in the actual app before attributing cause.

## Android after desktop

On laptop install Python 3.12 and Pillow 11.3.0; qpdf optional for encrypted fixture generation. From repository root:
    python -m pip install Pillow==11.3.0
    python benchmarks/large-pdf/generate.py --pages 500 --out fixtures-alpha6
    python benchmarks/large-pdf/prepare.py --out step0-lab
    python step0-lab/serve.py --dir step0-lab --events step0-phone-events.jsonl
Copy only scan/vector/mixed PDFs to phone (ensure enough storage). Use adb reverse tcp:8080 tcp:8080 and open http://localhost:8080/ in Chrome. First test a 2-page fixture. Then one 500-page file per fresh browser session. Close other tabs, note device, battery, thermal and whether powered. Start existing Monitor v2 from another CMD before pressing Run baseline:
    python benchmarks/android/monitor.py --seconds 900 --interval 2 --label step0-scan-balanced
Stop with Ctrl+C after completion or failure; save report.json/samples.csv, local server events JSONL and exported browser report if available. Repeat separately for vector/mixed. Do not run all at once. Record actual app failure separately if lab differs. If app crashes, preserve last server checkpoint, ADB logs and sampled coverage; never infer exact failure stage beyond recorded evidence.

## Gates before architecture changes

Step 0 must report desktop and physical 4 GiB phone outcomes, including last stage, errors and sampled PSS/coverage. If 500 pages succeeds, report it and investigate actual failing file/mode instead of fabricating failure. If a run fails, stop that run and diagnose. Later acceptance uses independently rendered exact lossless parity in MuPDF and PDFium, text/link/bookmark preservation, explicit lossy floors and readable document inspection, qpdf checks, bounded cancellation and randomized policy invariants. No automatic metadata stripping. No unrestricted PDF parser or new runtime dependency in Step 0. Future CCITT G4 and lossless JBIG2 are research only. Ghostscript/MuPDF desktop baselines only; licensing audit required before any redistribution. No Toolbox integration.
