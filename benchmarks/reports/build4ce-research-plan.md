# Build 4C–4E research lab

Status: implementations committed; correctness and performance validation pending. [CI run](https://github.com/BABACHURAN/CUPE/actions/runs/47727543473). Alpha.3 remains published; 4A is the previously validated Linux Chrome candidate. Rejected 4B is not included.

## Independent variants
- 4C starts from 4A and defers variance only after the negative A guard. No extra upper-threshold bypass.
- 4D starts from 4A, retains two Float64 column arrays of the current width in an explicit session with a maximum width of 16384. Scratch is zeroed for each job, charged to tracked accounting for each run, disposed explicitly; outputs remain independent. Repeated jobs share the session inside one lab worker. No production persistent-worker integration.
- 4E starts from 4A, produces a borrowed row and consumes it in the native PNG stream. No full binary output is allocated by the streaming kernel. Full grayscale input remains caller-owned. Explicit scratch/row plus one raw staging block are tracked; stream queues, retained PNG chunks and native memory are not. Async row iteration and compression may increase latency.

At 3072×4080, calculated baseline pipeline tracked peak is 12,598,293 bytes; 4E explicit tracked peak is 116,757 bytes. This is a planned accounting comparison, not physical memory or a measured speedup.

## Lab
Open benchmarks/competitive/build4ce-browser/index.html using HTTPS or a local static server. Kernel mode compares Build 3, 4A, 4C and 4D using balanced order. Pipeline mode compares 4A + PNG vs 4E with alternating order and decoded pixel parity outside timing. Six fixture kinds, three resolutions, JSON reports and cancellation. No offline reload cache; all computation local once modules load. Start at 1 MP; large pipeline validation itself may allocate substantial memory.

## Acceptance
Require exact parity, cancellation/retry and budget tests, then same-session timing and tracked bytes. No promotion based solely on calculated allocations. Android physical RAM, representative actual scans, cold-start and low-memory compatibility remain separate gates. No production release or Toolbox changes. Record failed variants and avoid combining unvalidated changes.
