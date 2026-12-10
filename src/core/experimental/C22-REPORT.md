# C22 — Unified resource accounting

Research predecessor: C21 `146e8eaa9a9fe460295b84a2564740303a4dbf9f`. This is an additive, standalone Core API; no changes to existing pipeline, browser labs, Toolbox or production code.

## Contract

- Atomic reservations across `memoryBytes`, `tempBytes`, `workerSlots` and `cpuSlots`. A failed admission or resize leaves every dimension unchanged.
- Capacity arithmetic uses safe integers and subtraction-based admission to avoid overflow. Lease release is idempotent. Read-only lease snapshots and defensive stats copies prevent accidental bookkeeping corruption.
- `close()` refuses outstanding leases. The caller must confirm resource ownership ended (workers stopped, files removed, scratch released) before releasing a reservation. Cleanup retry is caller-managed; no forced release or OS-level reclamation is claimed.
- A fixed memory partition presents the existing budget interface (`capacity`, `used`, `available`, `peak`, `reserve`, `close`). The parent reservation counts once, and partition closure rejects outstanding child leases. Existing Core adapters have not been migrated or compatibility-tested in this build.
- CPU slots are admission units, not measured utilization. All quantities are declared estimates, not physical RAM, OS disk quotas, worker heap, or CPU enforcement. Trusted adapters must reserve sufficient resources before allocating. No async admission queue or automatic scheduling is included.

## Local evidence

Linux, Node v22.16.0. `node --test c22.test.mjs`: 11 passed, 0 failed, 0 skipped. Includes 10,000 deterministic randomized operations with per-operation conservation and capacity checks; a real Node worker writing a 1 KiB temporary file, with the lease retained through exit and explicit deletion; simulated cleanup fault and successful retry; strict closure; atomic rejection and resize; invalid input; maximum-safe-integer arithmetic; immutable snapshots; memory partition ownership. Worker memory use is not measured in that test.

## Remaining gates

No end-to-end speed claim. Full C20/C21 regression, actual pipeline integration, memory estimates and browser/Android validation remain pending. C23 should implement bounded scheduling with cancellation, starvation policy and admission backpressure on this ledger. No release or merge into main authorized.
