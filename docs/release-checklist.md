# Release checklist

Every release candidate must have:
- [ ] Frozen source revision, dependency and license audit.
- [ ] Correctness and full regression CI for the exact release commit.
- [ ] Raw benchmark evidence, fixture hashes, medians, IQR, paired throughput and limitations.
- [ ] Separate cold-start and warm measurements; physical browser-memory measurement and tracked allocation reported separately.
- [ ] Review performance target and any regressions; no silent quality reduction.
- [ ] README, changelog, roadmap, architecture, package metadata and relevant lab labels synchronized.
- [ ] Verify links and offline behavior; disclose any untested hardware or browser.
- [ ] Explicit promotion decision, tag and GitHub prerelease; verify release assets and notes.
- [ ] Keep Toolbox integration separate.

Current released version: v0.2.0-alpha.3. Proposed Alpha.4 is gated by cold-start, physical memory, regression and target review. Do not bump stable metadata or publish a tag before promotion.
