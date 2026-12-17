# CUPE → Android Apps: Roadmap

Written 17 Dec 2026. Estimates use effort sizes (S / M / L), not dates.
Full review text preserved in the project notes; this file tracks phases and gates.

## Rules that never change
1. MIT where possible; every third-party licence recorded before it ships.
2. Fully offline after install.
3. Memory-bounded, cancellable, cleans up on success, failure and cancel.
4. No silent quality loss; lossy modes are explicit user choices.
5. Report measured numbers only; label estimates as estimates.
6. No Chirag's Toolbox changes without approval.
7. Benchmark-gated: nothing is "faster" or "smaller on RAM" without paired real-device evidence.

## Phase 0: Decide the PDF track (S)
A. Own pipeline (Muse V5.10.7, MIT-compatible) · B. MuPDF Build 7.3 (AGPL-3.0-or-later)
Options: (1) A only. (2) A default + B optional AGPL add-on. (3) B only, engine/apps AGPL.
Deliverable: docs/decisions/0001-pdf-track.md. Notices/README licence clarity done 17 Dec 2026 (PR #61).

## Phase 1: Make it a library (L)
One live core in src/core; frozen snapshots marked FROZEN.md; facade src/index.js
createCupe({budgetBytes}) with compress / resizeImage / scanDocument, AbortSignal
everywhere, one shared budget, UI-free tests, housekeeping (README title first,
upstream.tar.gz to Release asset, archive old labs, collapse workflows).
Exit gate: facade tests + existing suite pass, 20-line example, tag v0.3.0-alpha.1.

## Phase 2: Real-device gate (M)
POCO M5 + one more device; Apollo 11 and 50/100/200 MB PDFs; PSS + tracked bytes;
cancel latency; OPFS leftovers after cancel/crash. No RAM claim without matched baselines.

## Phase 3: Android packaging (M)
PWA first (manifest, offline SW caching WASM), then TWA before Capacitor.
Signed debug APK compressing fully offline; share intent in/out; Wake Lock.

## Phase 4: First real app (M)
Toolbox integration only with written approval, feature flag, fallback, paired benchmark.

## Phase 5: Release hygiene (M)
Signed AAB, Play internal track, data-safety form, in-app licence screen, benchmark CI.

## Phase 6: Grow carefully (ongoing)
New tool admission: facade plug-in, shared budget, AbortSignal + cleanup tests,
verified output, real-device benchmark, licence recorded.
Order: Extract Embedded Images → Format Converter → ZIP → PDF OCR.

## Milestones
- [x] M0 PDF track decided: Option 2 (A default + B AGPL add-on), 17 Dec 2026
- [ ] M1 single core + facade → v0.3.0-alpha.1
- [ ] M2 Android evidence report
- [ ] M3 signed APK offline
- [ ] M4 Toolbox behind flag, with approval
- [ ] M5 Play internal testing
- [ ] M6 next tool via checklist
