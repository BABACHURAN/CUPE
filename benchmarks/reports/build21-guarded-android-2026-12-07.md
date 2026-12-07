# Build 2.1 — Android competitive assessment (2026-12-07 IST)

**Decision: retain frozen alpha.3 for mobile production; guarded Build 2.1 remains experimental.** No production or Toolbox changes. Desktop gains (21.8–24.7% paired throughput) did not reproduce on this Android device. See [desktop assessment](build21-guarded-desktop-2026-12-07.md).

## Provenance and protocol

Browser package head `4f856f4b652596c0db15d4259e4f9d88e60510e5`, guarded kernel commit `521b4eea02a07b84597b5cd3537591f8ab638bea`. Browser revisions CBS-build21-browser-2-toolbox and CBS-build21-memory-2-toolbox. Android model 22071219CI, MT6789V/CD, Android 14, MemTotal 3758992 KiB; Chrome 158 reports 4 GiB deviceMemory, 8 logical cores. Single physical phone, wireless ADB. Dates December 6 UTC / December 7 IST.

Shadowed synthetic fixture v1, seed 42, dimensions 1000x1000, 1500x2000, 3072x4080; radius 15, k=.2, R=128, 64 MiB budget, cooperative CUPE. Each comparison includes two warmup pairs and 16 alternating measured pairs. Doxa pinned f95c0c04a49287d17f53c7582162ef6278309b6f; benchmark only. Toolbox adapter uses native adaptiveBW from blob d656ef1cdbc04b0f28421cc0fef1ff8c51024596, radii 45/68/90, k=.18, R=128, flat-paper correction, including gray/RGBA adapter overhead; not whole scanner or PDF workflow. Doxa hashes are actively verified only in Doxa comparisons.

## Paired speed (ms)

Each row is its own paired session. Ratio is median of baseline time / guarded time, not ratio of across-session medians. Wins count guarded faster; ties separate. IQR uses linear quantiles.

| Baseline | MP | Baseline median / best / IQR | Guarded median / best / IQR | Paired ratio median [min,max]; IQR | Guarded wins / ties |
|---|---:|---|---|---|---|
| alpha.3 | 1 | 27.80 / 27.60 / 1.60 | 27.65 / 27.50 / 0.50 | 1.00362 [0.98316,1.07609]; .01714 | 10 / 5 |
| alpha.3 | 3 | 92.00 / 90.70 / 1.175 | 91.50 / 90.90 / .85 | 1.00713 [.96218,1.04555]; .01557 | 12 / 0 |
| alpha.3 | 12.53 | 388.25 / 385.70 / 6.40 | 387.85 / 381.20 / 11.425 | 1.00064 [.93699,1.05299]; .02475 | 8 / 0 |
| Doxa | 1 | 19.60 / 19.20 / .225 | 27.80 / 27.40 / 1.65 | .70163 [.61563,.71223]; .03944 | 0 / 0 |
| Doxa | 3 | 57.80 / 55.10 / 2.05 | 91.40 / 89.70 / 2.15 | .62156 [.55281,.70362]; .02944 | 0 / 0 |
| Doxa | 12.53 | 230.60 / 228.70 / 1.675 | 416.20 / 412.30 / 2.725 | .55522 [.53654,.57887]; .00484 | 0 / 0 |
| Toolbox | 1 | 63.55 / 58.20 / 9.825 | 29.10 / 27.50 / 2.875 | 2.21983 [1.66882,2.55700]; .18911 | 16 / 0 |
| Toolbox | 3 | 178.20 / 173.70 / 13.70 | 91.65 / 91.20 / 1.35 | 1.94096 [1.78208,2.31223]; .17038 | 16 / 0 |
| Toolbox | 12.53 | 751.80 / 717.30 / 39.175 | 391.55 / 386.90 / 7.90 | 1.87446 [1.68426,3.03828]; .09579 | 16 / 0 |

9/9 complete, 144 measured pairs, 288 successful measured engine calls, 793,620,480 compared pixels, zero mismatches (including Toolbox diagnostic comparison). Every measured output has synthetic ink F1=1. Exact expected only for alpha.3 and Doxa; Toolbox parameters differ, so agreement is fixture-specific. Doxa wins 48/48; guarded wins 48/48 against Toolbox. Guarded vs alpha.3 gains 0.36%, 0.71%, 0.064% paired throughput, below observed ratio IQRs, with losses as well as wins; no meaningful mobile improvement established.

## Android physical memory

Four independent 12,533,760-pixel sessions in fixed order alpha3 rerun, guarded, Doxa, Toolbox. Baseline 15s, setup with two warmups, 30 operations every 2s, cooldown 15s. Monitor v2 global dumpsys meminfo + process inventories before/after, requested 120s at 2s intervals. All 120 measured operations complete. Identical fixture input SHA-256 911b1e9d67a0541ea87eac499eda5c81c715484c6edaf608ccb212eb66556b77. CSV rows exactly match JSON metrics. 129/131 valid complete-coverage PSS samples; two excluded Doxa samples. No monitor command errors; sampled thermal status 0. Battery 34–35%, unplugged. The earlier alpha3 trial is excluded in favor of explicitly requested rerun.

Align phase UTC timestamps against monitor started_utc plus elapsed_s; require whole sample interval to lie inside phase and complete PSS coverage. This is conservative but host/device clock synchronization and monitor metadata-to-loop startup offset are not calibrated. Median collection durations 3.791/3.739/3.6375/3.819 seconds, so requested 2s cadence was not achieved. PSS is whole Chrome aggregate, not engine-exclusive allocation; sampled maxima are not instantaneous peaks.

| Engine | Valid/all | Idle n | Workload n | Idle median MiB | Workload median | Workload max | Median delta | Max delta | Operation median / IQR ms |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| alpha.3 | 32/32 | 3 | 15 | 376.347 | 406.949 | 420.471 | 30.603 | 44.124 | 386.75 / 5.125 |
| guarded | 33/33 | 2 | 15 | 325.672 | 367.658 | 384.697 | 41.986 | 59.025 | 386.65 / 7.10 |
| Doxa | 32/34 | 3 | 16 | 321.684 | 408.956 | 424.578 | 87.272 | 102.895 | 232.25 / 5.525 |
| Toolbox | 32/32 | 2 | 15 | 408.506 | 686.754 | 977.379 | 278.248 | 568.873 | 753.75 / 25.975 |

Deltas subtract each session's median idle PSS. Guarded max delta was 89.6% lower than Toolbox and 42.6% lower than Doxa; alpha.3 max delta was smaller than guarded. These are descriptive single-session observations, not causal or generalizable estimates. Tracked CUPE output+scratch is 12 MiB (both builds), Doxa heap capacity 36 MiB, Toolbox summed explicit array allocations ~298.94 MiB: these are different accounting definitions and must not be compared as physical RAM. Doxa post-cooldown PSS fluctuated substantially; not evidence of a leak. Different idle/swap states, fixed order, no repeat sessions or 2 GB device, synthetic fixture only.

## Source fingerprints

Original exports retained by operator; this is a reduced report, not a raw-data archive. SHA-256:
```
alpha3 1MP 55eaa9bcdd6d63839b895a4917daf8cc1e0d394dd1dbb7f201378ecbfcd16919
alpha3 3MP e8a82b98561560fbef52594c60c18f195fab2303eb6d9321ebcca97fc806d9ec
alpha3 12.53MP 9912635490e4c292f0e262d4f888ee5c2dd6337ced671db70d6cd065c6684b6e
doxa 1MP a09fa6016981519fb3f916f27cc4cf6938573363554d8928aab95e92ca01e0aa
doxa 3MP 34d47bb1bbdd7e8a04c65e85109047a8984fd04cf4b29d866e4bd9c156146c0b
doxa 12.53MP 75f81b127bc2b0cd96c695e4172803636f687eb76dea749d462e9dba9a6e6350
toolbox 1MP b9b1cb760446c5284b1b7668c10b4508b7d08110186fd072afdb4af63282af0b
toolbox 3MP fcb2681da390e63b0510762fc1e031d32f2d583e85aca4f7e215ba079f011e5e
toolbox 12.53MP d6000f21c241f371acb78fb4181d529faf2f7368e791e7936e7232e070855c95
memory browser alpha3 fee7632906c7c8bd42739899f9002fc9e22063fd2685701c09f54e1e6bd83f63
memory browser guarded c30b117a870df634122d362bb7affd0f5b946bf8110b5bc1df0975de399aff77
memory browser doxa c0126d22dd3e885bbef739540da2d9b842e4af0bad82491bb5765873a14ca12e
memory browser toolbox fff92745544ff111e4610e426b3706f52813b2864040b22ffbae4b64e24d542b
monitor alpha3 15bb4235cffdc67c7af305c8b4086454f918ffe5fcea7d702d1ffee82ac52292
monitor guarded 01820a650f6aa59b8e11093df8d17cf97b81b1f84419234d8202fb8902db4e88
monitor doxa ef8655c22a6639713b3c75f8bff3f34f7909a55ee43a6a02c6d12314023d8dca
monitor toolbox 4fc56e5a3a261cdbecf8708750c6d1d18c7e861595f08caf1eb6285c85c169b3
```

## Next experiment (proposal, not implemented)

Start from frozen alpha.3, profile rolling-row hot loop on target Android; isolate one optimization, e.g. reuse reciprocal of invariant interior window count only if exact parity holds (floating rounding may differ). Retain Float64 scratch, all reference oracles and exact threshold. Reject any pixel mismatch or mobile regression; run paired desktop and Android with at least 16 measured pairs, evaluate real document fixtures and 2 GB memory separately. No Doxa production dependency, no automatic engine switch, no change to Toolbox until separate integration approval.
