# R17 — Physical Android comparison gate (not yet run)

## Launch on PC
Install Git, Python 3 and Android platform-tools. Connect an authorized phone using USB or wireless ADB. From Windows CMD:
```cmd
git clone --branch research/cupe-core --single-branch https://github.com/BABACHURAN/CUPE.git cupe-r17
cd cupe-r17
python -m http.server 8080 --bind 127.0.0.1
```
In another CMD with adb on PATH:
```cmd
adb devices
adb reverse tcp:8080 tcp:8080
```
On phone Chrome open http://127.0.0.1:8080/src/core/experimental/scanner/scanner-lab-r17.html . Keep PC/server/ADB connected. This is local serving, not an installed PWA/offline reload test. No upload of input photos. Browser modules/worker may fail on unsupported browsers; record error, do not silently fall back.

## First smoke
One tab, small JPEG or PNG. Suggest corners, adjust manually, confirm, select R15 then process and save PNG/JSON; switch to R16 without changing corners, repeat. Verify same output dimensions, visually inspect and compare decoded pixels on PC. Do not equate equal PNG size with exactness. Cancel processing and retry; cancellation unavailable during native decode. Save each success report before next run; report failures manually. Test all 5 filters on printed, notebook, shadowed, skewed, faint pencil, colored diagram and large (~12.5 MP) photos. No confidential files. Check tiny fixtures before larger ones.

## Physical memory
From checkout root in another CMD (adb on PATH):
```cmd
python benchmarks/android/monitor.py --adb adb --seconds 15 --interval 2 --label r17-idle
python benchmarks/android/monitor.py --adb adb --seconds 90 --interval 2 --label r17-r15-p32
python benchmarks/android/monitor.py --adb adb --seconds 90 --interval 2 --label r17-r16-p32
```
Use absolute adb.exe path if required. Use --serial when multiple devices connected. Monitor v2 only; see benchmarks/android/README.md. Check stable complete coverage for aggregate browser PSS/RSS; sampling can miss peaks and affect timing. Use at least three matched runs per route with alternating order, similar thermal/charging state, idle before/after, repeat short tasks during capture. Record model/Android/Chrome, fixture identifier, engine/mode, crop coordinates, successes/failures, JSON reports and monitor samples. No automatic upload. Stop on OOM/tab crash/thermal warning; do not force larger workloads. Node RSS is not Android PSS. Browser UI, actual device speed/RAM, quality and offline behavior remain pending.
