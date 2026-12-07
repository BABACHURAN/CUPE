# CUPE core specification — current Alpha.3 contract

## Runtime
A task is an async function receiving a context with AbortSignal, reportProgress and reserve(bytes). Results are caller-owned. Errors propagate; cleanup runs on success, failure and cancellation. Progress is a fraction from zero to one. A runtime instance permits one active task and rejects concurrent calls. Future adapters may add queueing and lazy loading without changing the contract.

## Memory
Default tracked working-buffer budget: 64 MiB, configurable. Reservations are explicit, released idempotently and scoped to a job. This accounting does not bound browser process RAM, caller inputs, native encoder allocations or garbage collector behavior. No automatic quality or resolution reduction.

## Current image implementation
Reference, banded and rolling grayscale Sauvola; rolling output plus scratch is width × height + 16 × width bytes. Native streaming grayscale PNG export preserves exact 8-bit values. See [architecture](architecture.md).

## Benchmark and acceptance
Follow the [benchmark protocol](benchmark-protocol.md) for separate first-use and warm timings, raw samples, exact parity, tracked allocations and physical memory. Release checks include memory budget, cancellation, concurrent calls, cleanup, regression tests, offline validation and documented hardware coverage. See [release checklist](release-checklist.md). Build 3 is an unreleased candidate.

## Offline
No remote runtime dependencies for the released kernel. Hosted deployment freshness and compatibility must be checked separately; do not infer real-device offline behavior from local tests alone.
