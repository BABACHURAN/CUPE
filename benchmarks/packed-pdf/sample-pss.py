"""Run on the laptop, not the phone. Python standard library only."""
import argparse, csv, json, re, subprocess, time
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument("--label", required=True)
p.add_argument("--package", default="com.android.chrome")
p.add_argument("--serial")
p.add_argument("--seconds", type=int, default=190)
p.add_argument("--interval", type=float, default=2)
a = p.parse_args()
if not re.fullmatch(r"[A-Za-z0-9_-]+", a.label) or a.seconds <= 0 or a.interval <= 0:
    p.error("Invalid label, duration or interval")
adb = ["adb"] + (["-s", a.serial] if a.serial else [])
def shell(*args):
    return subprocess.check_output(adb + ["shell", *args], text=True, encoding="utf-8", errors="replace", timeout=60)
def clock():
    t0 = time.time()
    phone = int(shell("date", "+%s").strip()) * 1000
    t1 = time.time()
    return {"hostMidpointMs": (t0+t1)*500, "phoneEpochMs": phone,
            "estimatedPhoneMinusHostMs": phone+500-(t0+t1)*500,
            "roundTripMs": (t1-t0)*1000, "phoneResolutionMs": 1000}
def parse_pss(s):
    # Use system-wide per-process PSS; do not sum repeated package summaries.
    section = re.search(r"(?ms)^Total PSS by process:\s*\n(.*?)(?=^Total PSS by |\Z)", s)
    if not section:
        raise ValueError("Missing Total PSS by process section")
    found = {}
    for line in section.group(1).splitlines():
        m = re.match(r"\s*([\d,]+)K:\s+(\S+)\s+\(pid\s+(\d+)", line)
        if m and (m[2] == a.package or m[2].startswith(a.package + ":")):
            found[int(m[3])] = {"name": m[2], "pssKiB": int(m[1].replace(",", ""))}
    if not found:
        raise ValueError("No matching browser processes")
    return found

out = Path("cupe-ram-" + a.label + "-" + time.strftime("%Y%m%d-%H%M%S"))
out.mkdir(exist_ok=False)
sync_start = clock()
print("Clock sync:", sync_start, flush=True)
print("Sampling browser PSS. Start the phone session now.", flush=True)
start = time.monotonic()
n = 0
try:
    with (out/"samples.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["index","hostStartMs","hostEndMs","estimatedPhoneMidpointMs","durationMs","pssKiB","processCount","processes","error"])
        w.writeheader()
        while time.monotonic()-start < a.seconds:
            tick = time.monotonic()
            t0 = time.time()*1000
            processes, error = {}, ""
            try:
                raw = shell("dumpsys", "meminfo")
                (out/f"raw-{n:03d}.txt").write_text(raw, encoding="utf-8")
                processes = parse_pss(raw)
            except Exception as e:
                error = str(e)
            t1 = time.time()*1000
            total = sum(v["pssKiB"] for v in processes.values()) if processes else None
            w.writerow(dict(index=n,hostStartMs=t0,hostEndMs=t1,estimatedPhoneMidpointMs=(t0+t1)/2+sync_start["estimatedPhoneMinusHostMs"],durationMs=t1-t0,pssKiB=total,processCount=len(processes),processes=json.dumps(processes),error=error))
            f.flush()
            print(n, round(total/1024, 2) if total is not None else error, "MiB PSS", flush=True)
            n += 1
            time.sleep(max(0,a.interval-(time.monotonic()-tick)))
except KeyboardInterrupt:
    print("Stopped by user.")
finally:
    try:
        sync_end = clock()
    except Exception as e:
        sync_end = {"error":str(e)}
    (out/"metadata.json").write_text(json.dumps({"label":a.label,"package":a.package,"requestedIntervalSeconds":a.interval,"requestedDurationSeconds":a.seconds,"samples":n,"clockStart":sync_start,"clockEnd":sync_end,"scope":"Summed PSS of matching process names; may omit browser-attributed processes with other names. Non-instantaneous dumpsys sampling can miss transient peaks."},indent=2),encoding="utf-8")
    print("Saved:",out)
