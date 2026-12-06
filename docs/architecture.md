# CUPE architecture — proposed v0.1.0

Status: pending architecture approval.

```mermaid
flowchart TD
 A[Tool or playground] --> B[Public API]
 B --> C[Shared runtime]
 C --> D[Lazy module loader]
 D --> E[Image]
 D --> F[PDF]
 D --> G[Future modules]
 E --> H[Validation and cleanup]
 F --> H
 G --> H
```

Core: scheduling, estimated memory budgets, worker lifecycle, progress, cancellation and cleanup. Default one heavy job. No silent quality reduction. Native browser APIs first; dependencies justified by tests. Future modules: layout, document, data, archive, OCR/AI and file services. Image and PDF first. Offline assets must be locally available; no network processing.

Scanner: preview, sequential full-resolution decode, banded Sauvola with overlap, encode, release, assemble. PDF compression: inspect embedded images, preserve unsupported objects, recompress eligible images, validate size and quality, serialize. Preserve text and vectors; signed/encrypted PDFs require explicit handling.

Browser memory estimates are not hard process limits. No performance promises before real-device tests.
