# C21 — worker lifecycle hardening

Research predecessor: C20 `db68d64b28b5feeac381e81fc9cb7dec1266caa1`. Worker reference blob `b88a8b1206cab358104263ad1b73e21532d77e15` unchanged from Core R4. No browser engine, Toolbox or native app changes.

## Findings and fixes

- A valid response followed by a fault before the settlement microtask could leave a failed worker reusable. Mark the slot invalid synchronously and retire it even when a reply already settled the job. The valid response remains valid; the faulty worker is never reused.
- Pool close used fail-fast Promise.all; one termination failure could reject before other slots completed cleanup. Drain all slots with allSettled and aggregate errors. Concurrent close calls share a cleanup promise; later close can retry failed termination.
- A failed termination replaced the original task failure. Preserve both errors in AggregateError and fail closed.
- Reject timeouts above the portable signed 32-bit timer maximum, avoiding Node clamping huge delays to 1 ms.

## Local validation

Node v22.16.0, Linux. Exact reference blobs verified: worker pool b88a8b1206cab358104263ad1b73e21532d77e15; R34 suite 2c9d15c7b64ec44fa894f0034de8705d46e07efb; buffer pool 027d42481489b78b36805963b19c83bf322648f5; fixture 93fcbb6ea82f9c234fef5d6c722a06515d9bfc96; budget 4fca96892e0b6248d96dd46a130ac7020ab46782.

`node --test r34.test.mjs c21.test.mjs`: 20 passed, zero failed/skipped (13 prior tests including actual Node workers, 7 new fault-injection tests). New tests against unchanged reference: 1 pass, 6 failures. New tests use deterministic EventEmitter worker doubles for fault ordering, close barriers, timeout validation and retry; older tests include browser-shaped doubles and 500 real-worker jobs. No browser/Android validation or end-to-end speed benchmark. These are correctness changes, not a claimed throughput improvement. A worker whose termination never resolves can still block cleanup; no unsafe release of its resources is attempted. Full Core regression suite remains pending.
