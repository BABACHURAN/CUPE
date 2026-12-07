# CUPE architecture — Alpha.3 implementation and future design

Current published release: v0.2.0-alpha.3. The foundation and initial image kernels are implemented; the complete multi-engine architecture remains a target.

```mermaid
flowchart TD
 A[Tool or playground] --> B[Shared task runtime]
 B --> C[Image kernels]
 C --> D[Reference / banded / rolling Sauvola]
 C --> E[Streaming grayscale PNG]
 B -. planned .-> F[Lazy module loader / PDF / other engines]
 D --> G[Validation and cleanup]
 E --> G
```

## Implemented
The runtime coordinates a single active job per runtime instance, tracked-buffer reservations, progress, cancellation and cleanup. Image kernels operate on caller-owned grayscale data. The rolling Sauvola implementation uses output plus two Float64 column arrays; tracked allocation is width × height + 16 × width bytes. Reference and banded versions remain available for comparison. Streaming PNG uses native CompressionStream with bounded raw blocks and IDAT payloads; canvas export is an explicit alternative. Browser labs are not a production scanner integration.

## Proposed
Lazy module loading, broader worker orchestration and PDF, layout, document, data, archive and OCR modules. PDF compression should preserve text and vectors, inspect eligible embedded images and explicitly handle signed/encrypted files. Scanner decoding and full PDF assembly are future integration work.

## Constraints
Offline assets, no silent quality reduction, native APIs first, justified dependencies, cancellation and cleanup. Tracked buffers are not hard process memory limits. Build 3 is experimental; Alpha.4 promotion and Toolbox integration are separate decisions.
