# Build 5.1 — Toolbox PDF compatibility results

[CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47739326585) completed successfully. CUPE test revision ff1a232a482dfe045f34f55c82c52b3f09db3ae6. Toolbox library asset assets/lib-3.js pinned to commit 5624c662bf3d7289bf19c4ed0b282301d2525ed2; SHA-256 0f9a5cad07941f0826586c94e089d89b918c46e5c17cf2d5a3c6f666e3bc694f and Git blob edb12c72cdaa11b608eb5967cf1531892b7f3b31 verified by CI. Node 24. Evidence from CI logs, not independently downloaded artifacts.

| Dimensions / fixture | DPI | Y16 PNG bytes | P32 PNG bytes | Y16 PDF bytes | P32 PDF bytes | Inflated PDF image bytes (each) |
|---|---:|---:|---:|---:|---:|---:|
| 1003×129 shadowed | 300 | 1234 | 367 | 3096 | 3096 | 388161 |
| 1500×2000 noise | 200 | 473107 | 378519 | 673352 | 673352 | 9000000 |
| 3072×4080 shadowed | 300 | 66431 | 11561 | 131541 | 131543 | 37601280 |
| 3072×4080 document | 200 | 66431 | 11561 | 131538 | 131538 | 37601280 |

All eight single-page cases passed embedded stream decoding, dimensions, page geometry, and independent reference parity: 56393814 comparisons, zero mismatches. The pinned pdf-lib bundle emits /DeviceRGB, 8 bits per component, /FlateDecode in every case, even for packed grayscale input. The 12.53 MP image stream inflates to 37,601,280 bytes. These are decoded data sizes, not measured RAM or peak memory. P32's smaller PNG does not meaningfully reduce final PDF size through this embedding path. This is a compatibility gate for synthetic fixtures, not an end-to-end camera/UI, multi-page, PDF renderer, Android memory or production validation.

## Next experiment

Evaluate a constrained binary-scan PDF writer/adapter that preserves 1-bit DeviceGray image data (FlateDecode with correctly specified PNG predictor or re-encoded packed scanlines), using the same exact pixel contract and page geometry. Preserve existing pdf-lib fallback for unsupported inputs. Validate independently with PDF parsers/renderers, odd-width padding, polarity, multi-page documents and cancellation/memory behavior. Measure final PDF size and actual browser memory. This is a proposal, not an implemented PDF engine or general-purpose PDF compression solution. No change to Toolbox or CUPE main.

## Graph

![Existing PDF library encoded sizes](assets/alpha4/pdf-compatibility.svg)

[Consolidated release evidence](alpha4-release-report.md).
