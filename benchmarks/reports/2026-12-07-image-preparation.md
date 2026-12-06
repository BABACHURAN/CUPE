# Alpha.2 image preparation validation — 2026-12-07 IST

## Build 2
CI run [#25](https://github.com/BABACHURAN/CUPE/actions/runs/47690035103) passed. User supplied local browser reports from Windows Edge and two Android phones. Device attribution is based on the test sequence, not independently verified hardware identity.

| Input | Windows | Reported 4 GB Android | Reported 6 GB Android |
|---|---:|---:|---:|
| 1080 × 2408 PNG algorithm ms | 79.1 | 138.7 | 296.6 |
| 3072 × 4080 JPEG algorithm ms | — | 491.6 | 1371.0 |

Single runs; uncontrolled device conditions. Both phones processed above 12 MP with original dimensions retained. Reference comparison was disabled for large images. A built-in 1080 × 2408 sample on the reported 4 GB device gave zero mismatches across three paired runs, median 124.3 ms banded / 111.5 ms reference, and a readable exported PNG.

## Build 3 file-access hotfix
Build 2 failed intermittently on the 4 GB phone with browser decode and file-read errors, including a message about permissions after acquiring a file reference. The 6 GB phone reportedly worked. Root cause not independently reproduced.

Build 3 reads one bounded encoded snapshot on selection, retains a local Blob, accounts for encoded bytes in the decode estimate, clears the file input and uses a canvas preview. Encoded snapshot limit: 32 MiB. CI run [#35](https://github.com/BABACHURAN/CUPE/actions/runs/47692650115) passed at commit 8f7e298039e4b2c4ab39c43cc0004fbb61ed0620.

User-supplied build 3 report on the 4 GB device:
- JPEG 3072 × 4080 (12,533,760 pixels), encoded 2,650,836 bytes.
- Radius 15, k=0.2, R=128; 64 MiB algorithm budget, 128 MiB estimated decode budget; 1078 band rows, four bands.
- Algorithm samples: 506.4, 480.1, 476.7, 472.9, 476.0 ms; median 476.7 ms.
- Decode and grayscale: 457.5 ms; estimated decode working set 121,737,940 bytes.
- Tracked banded allocation: 67,061,072 bytes; calculated full-frame allocation: 213,188,368 bytes. Approximately 68.5% lower tracked allocation than the calculated reference.
- Reference disabled; large-image parity not measured.
- User supplied original and processed image; text readable, no obvious band seams at displayed scale, some thin strokes fragmented and exterior background noisy.
- User explicitly confirmed cancellation and subsequent successful processing without refreshing. Cancellation stage not independently logged.

## Remaining gates
Retest build 3 parity with a small fixture and verify offline reload, processing and export on HTTPS deployment. True region decoding, measured whole-browser peak memory, wider document quality coverage, and Toolbox baseline comparisons are not complete. Native full-frame decode is still used; estimates are not hard browser memory limits. No raw personal document images published. No Toolbox changes.
