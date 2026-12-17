# Decision 0001: PDF track

Status: DECIDED — Chirag, 17 Dec 2026. **Option 2.**

- Default PDF path: A, own pipeline (Muse V5.10.7), MIT-compatible.
- Build 7.3 MuPDF stays as an optional, separately licensed AGPL-3.0-or-later add-on,
  isolated in labs/android-engine-b7/ with its own LICENSE, NOTICE and source.
- The MIT engine and apps must not bundle MuPDF by default; shipping the add-on
  carries AGPL obligations for that combined work.

Evidence: Build 7.3 phone-proven on POCO M5 (Balanced 79.3% smaller, Extreme 92.2%).
Own pipeline: C19/Apollo benchmarks, phone gate pending (Phase 2), V5.10.7 source
preserved locally. Licence facts in THIRD_PARTY_NOTICES.md. Not legal advice;
review before any Play Store release.
