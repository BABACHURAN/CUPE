# Benchmark protocol

Pin source and baseline commits, dependency versions, fixture hashes, parameters, device/browser and environment. Use identical immutable inputs and settings for equivalent kernels; label native-parameter comparisons separately.

## Timing
- Measure first-use/cold performance in independent fresh workers separately from warm throughput.
- For warm diagnostics, default to eight warmup rounds and 16 measured rounds per engine. Check warmup convergence; more rounds may be required. Record all samples and exclude warmups only from warm statistics.
- Alternate paired execution order or balance multi-engine order (e.g. four-engine Williams design). Repeat sessions with a different starting order. Use identical-code A/A controls when investigating anomalies.
- Report median, IQR (Q3-Q1), min, max, counts, raw timings, per-round paired throughput ratios and wins. Keep outliers; disclose failures and exclusions. Do not interpret p95 from tiny samples as a robust tail estimate.
- Compare cooperative and no-yield only as separately labeled modes. Instrumented timer wait is wall time, not CPU time; instrumentation can perturb results.

## Correctness and memory
Check exact pixel parity for equivalent algorithms, fixture quality metrics, cancellation, responsiveness, output size and offline operation. No silent quality reduction. Distinguish explicit tracked working buffers from browser process PSS/RSS and native allocations. Record idle baseline, workload, cooldown, sampling cadence, process coverage and limitations for memory tests. RSS can double-count shared pages; browser-wide PSS is not engine-exclusive. Test on actual target hardware; browser-reported deviceMemory is approximate.

Use synthetic or licensed fixtures, not private documents. Preserve raw reports and identify any gaps. Reject correctness regressions. Evaluate cold-start and warm performance separately before promotion, and document target misses. See [release checklist](release-checklist.md).
