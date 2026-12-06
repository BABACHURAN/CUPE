# CUPE v0.1.0 — Core specification

Approved to begin foundation development; experimental algorithms and production integration remain separate.

## Contract
A task is an async function accepting a context with AbortSignal, reportProgress, and reserve(bytes). Results remain owned by the caller. Errors propagate; cleanup runs on success, failure and cancellation. Progress is a fraction from zero to one. The initial runtime permits one active task and rejects concurrent calls. Future adapters may add queueing, workers and lazy imports without changing the task contract.

## Memory
Default tracked working-buffer budget: 64 MiB, configurable. Reservations are explicit, released idempotently, and scoped to a job. This is accounting, not a browser process memory limit. No automatic quality or resolution reduction.

## Benchmark
Run baseline and candidate sequentially on identical immutable inputs; alternate order across repetitions. Report raw elapsed times and median, with no performance claims from synthetic smoke tests. Pin actual Toolbox baseline before comparing real algorithms. Keep output correctness checks separate from speed.

## Offline
No remote runtime dependencies. The initial playground uses synthetic input and is served locally; offline reload caching and GitHub Pages deployment are later acceptance gates.

## Acceptance
Unit tests for memory budget, cancellation, concurrent calls and cleanup; benchmark smoke test. Real-device tests and baseline parity remain required before claiming improvements.
