# Foundation manual validation — 2026-12-06

User-provided screenshots and manual checklist. Android Chrome, model 22071219CI, eight logical processors, browser RAM estimate 4 GiB. ADB MemTotal 3758992 KiB; MemAvailable 1054820 KiB in a separate snapshot. Thermal status 0; current CPU 36.649 C in a separate snapshot. Chrome main process PSS 239904 KiB, RSS 351248 KiB; not full browser memory. These ADB snapshots were not synchronized with the timing runs.

## Synthetic workload
32 MiB input, 64 MiB tracked budget.
- 1 worker: 981.9 ms (one completed run).
- 2 workers: 627, 526.4, 844.2, 743.4 ms; median 685.2 ms.
- 4 workers: 449.8, 338, 460.6, 490.7, 497.8 ms; median 460.6 ms.
- Windows Edge: four workers 321.5 ms (one run).
- Android 64 MiB input, 64 MiB budget, one worker: 2343 ms.

Cancellation and airplane-mode execution shown in screenshots. Budget rejection and repeated scaling passed per user checklist. Mixed online/offline runs, uneven sample counts, low phone battery; not a controlled comparison. No Toolbox performance claim. Automated regression testing and actual baseline adapters remain pending.
