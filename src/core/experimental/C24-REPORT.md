# C24 — Crash recovery and fault injection

Predecessor: C23 `4984b4ebf54c9081918b024aff2d51fff522e068`. Standalone experimental Node/Linux module. No changes to C20–C23 modules, PDF/browser labs, main, or Toolbox.

## Recovery contract

- Dedicated private local root, owned by current uid, with a unique scope per job. A bounded owner marker contains PID, Linux process start time, boot ID and PID namespace. Recovery checks PID identity rather than age or PID alone. Only a missing process or different process start time in the same boot and PID namespace is treated as dead.
- Live, foreign, malformed, missing or unverifiable owner records are retained. Scope/marker symlinks are rejected; a marker must be a small ordinary file. Before deleting a dead scope, recovery rechecks directory identity and marker contents. Root and adapters must be trusted; this is not protection against hostile same-uid path replacement or shared/network filesystems.
- The marker remains until all scratch contents have been removed and directory contents are rechecked. Failed deletion reports the error and leaves remaining scratch and ownership proof for retry. Concurrent calls to a scope's own close share a promise; failed close can be retried. An interruption between marker unlink and directory removal can leave an empty unmarked directory; it is retained conservatively.
- Scan uses streaming directory iteration, with a default maximum of 256 entries (configurable 1–4096). A truncated report is not proof the root is clean; repeated scans of a crowded directory may revisit the same entries. No resumable cursor or bounded recursive deletion duration is provided. Cancellation is checked between scopes; an in-progress filesystem operation is not forcibly interrupted.
- The job owner must be the only process writing into the scope (threads inside it are fine); no detached children, owner transfer or external writers. No automatic recovery after reboot or namespace change, no persistent output transaction journal, no OPFS or Android integration. Only temporary scratch is recovered, not unfinished PDF output. Existing supervised-job and task scheduler APIs have not been migrated.

## Evidence

Linux Node v22.16.0, unprivileged `nobody` account. `node --test c24.test.mjs`: 11 passed, zero failed, zero skipped. Tests include 12 real SIGKILL child crashes with scratch data, live-scope retention, repeated recovery, simulated PID reuse, foreign boot/namespace, corrupt/missing/oversized markers, symlink and non-private roots, pre-abort and scan bound, actual permission-denied cleanup followed by successful retry, and failed owner close followed by successful retry. Crash fixture creates 4096 bytes of scratch per child. No throughput or physical memory claims. Permission fault tests require non-root execution; they skip under root.

## Remaining gates

C25 should run combined C20–C24 regression, throughput and sustained stress tests, then integrate measured components behind a C26 Core API. Browser/Android recovery requires separate design and validation. No production merge or release.
