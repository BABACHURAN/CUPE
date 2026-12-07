# Build 2 — squared threshold correctness gate (2026-12-07 IST)

**Decision: STOP. Do not benchmark or promote.**

Candidate branch `dev-cbs-build2-squared`; [kernel-only diff](https://github.com/BABACHURAN/CUPE/commit/8d7fda374615478bc8f3e756972b8290a50e0516), [new randomized test](../competitive/squared-threshold.test.js), [gate data](build2-squared-threshold-2026-12-07.json), [regression CI #159](https://github.com/BABACHURAN/CUPE/actions/runs/47714120098).

## Scope

The alpha.3 production source blob was identical to the pre-experiment source on dev-cbs (c512c5d43892a06e51851b24bdb4cf94d772b08e). Float64Array already retained for both column buffers. Only rollingRow's four output sites and once-per-call constants/call arguments changed. The original reference, banded and legacy kernels, sums, windows, yields, scheduling and allocation accounting are unchanged. No earlier experiment combined into the kernel. Main, dev-cbs and Toolbox are unchanged by this Build 2 experiment. Previous reports untouched.

## Hard gate results

The seeded full Cartesian matrix over 6 widths × 6 heights × 4 radii × 6 k values × 2 R values × 6 kinds exercised 10,368 cases and 21,621,888 pixel comparisons, with zero mismatches against the unchanged full-frame reference. Both Node 22 and Node 24 logs reported the new test passed. However, npm test did not pass: Node 22 had 42/44 tests passing, two failures; the Node 24 job was cancelled after the matrix fail-fast (its logs also show two failures).

Existing shortcut-candidate.test.js line 17 reports one mismatched pixel between its original-threshold candidate and the new rolling kernel. The existing test includes R=Number.MIN_VALUE, which is accepted by the public validation (positive finite R). Independent JavaScript arithmetic reproduces the first failing case:

| Parameter | Value |
|---|---|
| Dimensions | 1 × 1 |
| Input | [128], uniform fixture, seed 42 |
| Radius | 0 |
| k | 0.2 |
| R | Number.MIN_VALUE (5e-324) |
| Mean, variance | 128, 0 |
| Original threshold | 102.4 |
| Original/reference output | 255 |
| Squared candidate output | 0 |

In binary64, R*R underflows to zero, c becomes Infinity, and c*mean*mean*variance becomes NaN. The comparison A*A > NaN is false even though A=25.599999999999994 is positive. Real-number equivalence does not imply floating-point equivalence across the accepted API domain. The existing test log records 1 !== 0; the exact parameters above are independently reproduced from the test's fixture order and arithmetic, not printed by that log.

A second failure is a pre-existing error in the previous shortcut experiment's test: it reserves width*8 scratch bytes instead of width*16, so RangeError precedes the expected AbortError. Neither test was modified or loosened. No fallback, tolerance, extra optimization or parameter restriction was added.

## Benchmark status

Not run. The hard gate requires all existing tests to pass and zero mismatches. No desktop or Android performance data, median, best, spread, PSS or new Doxa comparison exists for this candidate. No tests on other devices, 2 GB devices or Toolbox baseline. No speed or RAM improvement claimed. The JSON is a correctness-gate record, not measured benchmark data.

Chan (2019) and pinned Doxa CC0-1.0 research/comparator notices added to THIRD_PARTY_NOTICES.md on the isolated branch. The candidate remains an unmerged rejected experiment. Keep alpha.3 unchanged. Further work requires an explicitly approved separate change.
