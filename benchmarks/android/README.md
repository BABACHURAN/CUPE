# Android benchmark collector

Read-only ADB diagnostics using Python 3 standard library. No root, extra Android app, pip packages or system-setting changes.

On Windows, open CMD in the platform-tools folder, authorize USB debugging, and run:
```cmd
curl.exe -fL https://raw.githubusercontent.com/BABACHURAN/CUPE/main/benchmarks/android/monitor.py -o monitor.py
py monitor.py --adb .\adb.exe --seconds 60 --interval 2 --label worker-smoke
```
Open CUPE Lab on the phone before starting. Leave it idle for the first 10 seconds, run several tests, then leave idle again. Ctrl+C stops and saves completed samples. Reports are saved in cupe-reports/<UTC timestamp>/ as JSON and CSV. Export the separate CUPE Lab JSON for exact processing times.

PSS/RSS are summed only for matching process blocks returned by dumpsys meminfo; isolated renderer processes can be omitted. Summed RSS can double count shared pages. System CPU is aggregate utilization across cores, not Chrome CPU. Missing data is null; the first CPU sample is unavailable. Thermal values are current HAL readings when exposed. Sampling takes time and can miss short-lived peaks; the interval is a target, not a guarantee. ADB itself can affect performance. Record charging state, browser and test settings. Close unrelated tabs. Do not publish raw reports without review. No automatic uploads.

Example labels: idle, worker1, worker2, worker4. Keep input and tracked budget identical. For short jobs repeat them during collection; do not interpret sampled maximum as exact peak. Graphing and automated CDP orchestration are future additions.
