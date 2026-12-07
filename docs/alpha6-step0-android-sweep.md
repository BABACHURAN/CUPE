# Alpha 6 Step 0 — Android staged scanned sweep

Desktop reproduction crashed after the last recorded page-480 embed checkpoint on a 500-page scan. The follow-up uses per-page stage checkpoints and fixed-order single sessions on synthetic 50/100/250/500-page scans. Do not deliberately repeat a crash on a phone. A safe early stop is a recorded outcome, not a failure of the test protocol.

## Windows setup (once)
Download and extract the current research branch source ZIP. Open CMD in the folder containing benchmarks. Install Python Pillow, then prepare pinned baseline assets:
    python -m pip install Pillow==11.3.0
    python benchmarks/large-pdf/prepare.py --out step0-lab

Start with a two-page scan (use a distinct output directory per size so manifests are not overwritten):
    python benchmarks/large-pdf/generate.py --kind scan --pages 2 --out fixtures-alpha6/2

Generate 50, 100, 250 and 500 only as needed, replacing both occurrences of the page count in that command. Transfer the generated PDF to the phone, not the whole repository.

CMD 1:
    python step0-lab/serve.py --dir step0-lab --events step0-phone-events.jsonl

CMD 2:
    set "PATH=%USERPROFILE%\Downloads\platform-tools-latest-windows\platform-tools;%PATH%"
    adb devices
    adb reverse tcp:8080 tcp:8080

Open http://localhost:8080/ on Android Chrome. Close other Chrome tabs and heavy apps first. Keep browser/device settings constant; do not disable OS memory safeguards. Record device model, physical memory, battery/charging and browser version.

## For each run
1. Fresh tab, select the one synthetic scan, choose Balanced (150 DPI, JPEG quality 75%).
2. Start Monitor v2 in CMD 2:
       python benchmarks/android/monitor.py --seconds 900 --interval 2 --label step0-scan-2
   Replace the suffix with actual page count. Record at least 15 seconds of idle samples before clicking Run baseline.
3. Observe phone and terminal. Stop the browser test by closing its tab if the phone becomes sluggish, the available memory is critically low, Android reports severe thermal status (3 or higher), or the browser crashes. As conservative guide do not proceed with larger tests if available memory falls below 512 MiB or a smaller run already becomes unstable; sampled memory is delayed and this is not a hard safety guarantee. Do not repeat a crash for its own sake.
4. If completed, export JSON. Keep monitoring roughly 30 seconds after completion or stop. Ctrl+C in Monitor CMD saves report.json and samples.csv. Keep the local server running so checkpoints are captured.
5. Send the browser JSON (if available), monitor report.json/samples.csv, per-size manifest.json, and step0-phone-events.jsonl. For crashes, the server event log and monitor data are sufficient for a last-observed-stage report. No private PDF needed. Optional ADB crash-buffer logs may contain unrelated app details; inspect before sharing.
6. Close the lab tab, allow memory and temperature to recover before next size. Proceed 2 -> 50 -> 100 -> 250 -> 500 only while stable. If stopped, report the exact observed reason and don't advance. Do not run encrypted, malformed or high-expansion inputs on phone in this baseline sweep.

## Analysis
Host-side event receive time and monitor sample start/end times align approximately; network/probe latency and process enumeration delay are explicit limitations. Complete-coverage PSS samples only; no interpolated physical memory. Report sampled idle, active peak, observed page intervals and recovery, plus actual result and fixture hash. Use per-page checkpoints (get-page, render, JPEG, embed, serialize, cleanup). Growth correlated with pages is not proof of a library leak. The pinned raster function still releases canvas per page but retains output images and PDF.js document until final cleanup. Consider controlled ablation only after baseline review. Desktop sweep matrix uses separate hosted runners, one session per size, not paired/repeated benchmark medians. No implementation architecture changes yet.
