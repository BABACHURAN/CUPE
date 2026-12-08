# Unified codec suite v1 — research snapshot

Source commit: 0b985514e9261913ee192918a8c4d3f9f69eec32

Includes only the browser codec suite, isolated under this versioned path. Initial HTTPS module loading needs connectivity. Local synthetic PDF generation and processing; no upload. No production integration, release-tag changes, or existing engine changes. Browser JPEG may be RGB; local quality gate is not the independent two-renderer gate. Single-page OPFS batches; source cap 64 MiB in prototype, lab two pages only, full resolution staged on reported 4 GiB+ devices. Source and output files remain in OPFS until release; interrupted cleanup is tracked in localStorage, not guaranteed on browser storage errors. Close other lab tabs before cleanup. CCITT G4, JPEG 2000 and oracle MRC are desktop-only research.
