# Android benchmark collector

Read-only ADB diagnostics using Python 3 standard library. No root, extra Android app, pip packages or system-setting changes.

On Windows, open CMD in the platform-tools folder, authorize USB debugging, and run:
```cmd
curl.exe -fL https://raw.githubusercontent.com/BABACHURAN/CUPE/dev-alpha3/benchmarks/android/monitor.py -o monitor.py
python monitor.py --adb .\adb.exe --seconds 60 --interval 2 --label worker-smoke
```
Open CUPE Lab on the phone before starting. Leave it idle for the first 10 seconds, run several tests, then leave idle again. Ctrl+C stops and saves completed samples. Reports are saved in cupe-reports/<UTC timestamp>/ as JSON and CSV. Export the separate CUPE Lab JSON for exact processing times.

Monitor v2 reads the global dumpsys meminfo Total PSS/RSS by process sections, ignoring repeated OOM/category sections. It matches the browser package, colon-suffixed subprocesses and package_zygote. It checks ps -A before and after the dump. Aggregate PSS/RSS is null unless the corresponding section contains exactly the stable, nonempty matching PID inventory. Missing/extra PIDs and coverage flags are retained. Matching names are not proof of CUPE-only memory; other tabs and nonmatching external services remain outside scope. Summed RSS can double count shared pages. System CPU is aggregate utilization across cores, not Chrome CPU. Missing data is null; the first CPU sample is unavailable. Thermal values are current HAL readings when exposed. Sampling takes time and can miss short-lived peaks; the interval is a target, not a guarantee. ADB itself can affect performance. Record charging state, browser and test settings. Close unrelated tabs. Do not publish raw reports without review. No automatic uploads.

Use --transport ID or --serial SERIAL when more than one device is connected (transport IDs can change after reconnect). Start with a 15-second idle smoke test at a 2-second target interval; verify process coverage before running matched workload sessions. Global dumps can be slower than package-only dumps. Monitor v1 results are main-process observations when only one process was captured; do not compare those aggregates with v2 totals.

Example labels: idle, worker1, worker2, worker4. Keep input and tracked budget identical. For short jobs repeat them during collection; do not interpret sampled maximum as exact peak. Graphing and automated CDP orchestration are future additions.
