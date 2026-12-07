"""CUPE Android sampler. Read-only ADB diagnostics; Python standard library only."""
import argparse
import csv
import datetime as dt
import json
import pathlib
import re
import subprocess
import time
import shutil

def fields(text):
    return {k: int(v) for k, v in re.findall(r"^(\w+):\s+(\d+)\s+kB", text, re.M)}

MONITOR_VERSION = 3

def matches_package(name, package):
    return name == package or name == package + "_zygote" or name.startswith(package + ":")

def process_inventory(text, package):
    # Android ps -A default output: PID and NAME/CMD/ARGS columns.
    lines = [line for line in text.splitlines() if line.strip()]
    if not lines:
        return None
    header = lines[0].split()
    if "PID" not in header or header[-1] not in ("NAME", "CMD", "COMMAND", "ARGS"):
        return None
    result = {}
    for line in lines[1:]:
        cols = line.split(None, len(header)-1)
        if len(cols) != len(header):
            continue
        name = cols[-1].split()[0]
        pid = cols[header.index("PID")]
        if pid.isdigit() and matches_package(name, package):
            result[int(pid)] = name
    return result

def chrome_processes(text, package):
    # Parse ONLY the top-level per-process RSS and PSS sections of the
    # global dump; the later OOM and category sections repeat those PIDs.
    groups = {"pss": {}, "rss": {}}
    seen = set()
    active = None
    duplicates = set()
    for line in text.splitlines():
        heading = re.fullmatch(r"\s*Total\s+(PSS|RSS)\s+by process:\s*", line, re.I)
        if heading:
            active = heading[1].lower()
            seen.add(active)
            continue
        if not line.strip():
            continue
        if re.match(r"^\s*Total\s+", line, re.I) or not line[0].isspace():
            active = None
        if active is None:
            continue
        row = re.fullmatch(r"\s*([\d,]+)K:\s+(.+?)\s+\(pid\s+(\d+)(?:\s*/[^)]*)?\)\s*", line)
        if not row or not matches_package(row[2], package):
            continue
        pid = int(row[3])
        value = (row[2], int(row[1].replace(",", "")))
        if pid in groups[active] and groups[active][pid] != value:
            duplicates.add(active)
        groups[active][pid] = value
    out = []
    for pid in sorted(groups["pss"].keys() | groups["rss"].keys()):
        pss = groups["pss"].get(pid)
        rss = groups["rss"].get(pid)
        out.append(dict(pid=pid, name=(pss or rss)[0],
                        pss_kib=pss[1] if pss else None,
                        rss_kib=rss[1] if rss else None))
    return out, seen - duplicates

def coverage(processes, sections, inventory_before, inventory_after):
    result = {}
    stable = inventory_before is not None and inventory_after is not None and inventory_before == inventory_after
    expected = set(inventory_before or {}) | set(inventory_after or {})
    for metric in ("pss", "rss"):
        observed = {p["pid"] for p in processes if p[metric+"_kib"] is not None}
        result[metric] = {
            "complete": bool(stable and expected and metric in sections and expected == observed),
            "missing_pids": sorted(expected-observed),
            "extra_pids": sorted(observed-expected),
        }
    return result

def thermal(text):
    status = re.search(r"Thermal Status:\s*(\d+)", text)
    current = text.partition("Current temperatures from HAL:")[2].split("Current cooling devices")[0]
    temps = {name: float(value) for value, name in re.findall(r"mValue=(-?\d+(?:\.\d+)?),\s*mType=\d+,\s*mName=([^,}]+)", current)}
    return (int(status[1]) if status else None), temps

def cpu_ticks(text):
    m = re.search(r"^cpu\s+([0-9 ]+)", text, re.M)
    if not m:
        return None
    v = list(map(int, m[1].split()))
    return (sum(v[:8]), sum(v[3:5])) if len(v)>=8 else None

def cpu_percent(previous, current):
    if previous is None or current is None:
        return None
    total = current[0]-previous[0]
    idle = current[1]-previous[1]
    return round(100*(total-idle)/total,2) if total>0 and 0<=idle<=total else None

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--adb", default="adb")
    device = p.add_mutually_exclusive_group()
    device.add_argument("--serial")
    device.add_argument("--transport", type=int, help="ADB transport ID from adb devices -l")
    p.add_argument("--package", default="com.android.chrome")
    p.add_argument("--seconds", type=float, default=60)
    p.add_argument("--interval", type=float, default=2)
    p.add_argument("--label", default="smoke")
    p.add_argument("--out", type=pathlib.Path, default=pathlib.Path("cupe-reports"))
    a=p.parse_args()
    if not (0<a.seconds<=3600 and 0.5<=a.interval<=300):
        p.error("seconds must be 0–3600; interval 0.5–300")
    if not shutil.which(a.adb) and not pathlib.Path(a.adb).is_file():
        p.error("ADB not found: specify --adb with path to adb.exe")
    if not re.fullmatch(r"[A-Za-z0-9_.]+",a.package):
        p.error("Invalid package name")
    cmd=[a.adb]+(["-s",a.serial] if a.serial else ["-t",str(a.transport)] if a.transport is not None else [])
    def adb(*args):
        r=subprocess.run(cmd+list(args),capture_output=True,text=True,encoding="utf-8",errors="replace",timeout=15)
        if r.returncode:
            raise RuntimeError(r.stderr.strip() or r.stdout.strip() or "ADB failed")
        return r.stdout
    try:
        if adb("get-state").strip()!="device":
            p.error("Authorize and connect one Android device first")
    except (RuntimeError,subprocess.TimeoutExpired) as e:
        p.error(str(e))
    stamp=dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    directory=a.out/stamp
    directory.mkdir(parents=True)
    metadata={"monitor_version":MONITOR_VERSION,"memory_source":"global dumpsys meminfo process sections; ps inventory before and after","label":a.label,"package":a.package,"interval_s":a.interval,"duration_s":a.seconds,"started_utc":stamp}
    errors=[]
    def safe(*args):
        try:
            return adb(*args)
        except (RuntimeError,subprocess.TimeoutExpired) as e:
            errors.append({"command":" ".join(args),"error":str(e)})
            return ""
    for name,prop in [("model","ro.product.model"),("soc","ro.soc.model"),("platform","ro.board.platform"),("android","ro.build.version.release")]:
        metadata[name]=safe("shell","getprop",prop).strip() or None
    # Estimate device clock offset relative to host using the midpoint of an ADB round trip.
    clock_samples=[]
    for _ in range(3):
        t0=time.time()*1000
        d=safe("shell","date","+%s%3N").strip()
        t1=time.time()*1000
        if d.isdigit() and len(d)==13:
            clock_samples.append({"offset_ms":int(d)-(t0+t1)/2,"round_trip_ms":t1-t0})
    metadata["device_clock_sync"]=min(clock_samples,key=lambda s:s["round_trip_ms"]) if clock_samples else None
    rows=[]
    previous=None
    start=time.monotonic()
    print("CUPE monitor v3: sampling PSS/RSS with process coverage checks. Ctrl+C stops and saves.",flush=True)
    try:
        while time.monotonic()-start<a.seconds:
            tick=time.monotonic()
            sample_start_ms=time.time()*1000
            mem=fields(safe("shell","cat","/proc/meminfo"))
            cpu=cpu_ticks(safe("shell","cat","/proc/stat"))
            before=process_inventory(safe("shell","ps","-A"),a.package)
            processes,sections=chrome_processes(safe("shell","dumpsys","meminfo"),a.package)
            after=process_inventory(safe("shell","ps","-A"),a.package)
            cov=coverage(processes,sections,before,after)
            status,temps=thermal(safe("shell","dumpsys","thermalservice"))
            batt=safe("shell","dumpsys","battery")
            level=re.search(r"^\s*level:\s*(\d+)",batt,re.M)
            plugged=re.findall(r"^\s*(?:AC|USB|Wireless|Dock) powered:\s*(true|false)",batt,re.M)
            def aggregate(key):
                return sum(x[key] for x in processes if x[key] is not None) if cov[key.split("_")[0]]["complete"] else None
            row={"host_start_epoch_ms":sample_start_ms,"host_end_epoch_ms":time.time()*1000,"elapsed_s":round(tick-start,3),"mem_total_kib":mem.get("MemTotal"),"mem_available_kib":mem.get("MemAvailable"),"swap_used_kib":mem["SwapTotal"]-mem["SwapFree"] if "SwapTotal" in mem and "SwapFree" in mem else None,"system_cpu_percent":cpu_percent(previous,cpu),"chrome_pss_kib":aggregate("pss_kib"),"chrome_rss_kib":aggregate("rss_kib"),"chrome_process_count":len(processes),"expected_process_count":len(set(before or {}) | set(after or {})),"pss_coverage_complete":cov["pss"]["complete"],"rss_coverage_complete":cov["rss"]["complete"],"thermal_status":status,"cpu_c":temps.get("CPU"),"gpu_c":temps.get("GPU"),"battery_c":temps.get("BATTERY"),"skin_c":temps.get("SKIN"),"battery_percent":int(level[1]) if level else None,"powered":("true" in plugged) if plugged else None,"sample_duration_s":round(time.monotonic()-tick,3)}
            previous=cpu
            rows.append({"metrics":row,"processes":processes,"coverage":cov,"inventory_stable":before is not None and after is not None and before==after})
            print(f'{row["elapsed_s"]:6.1f}s | processes {row["chrome_process_count"]}/{row["expected_process_count"]} | PSS KiB {row["chrome_pss_kib"]} | available KiB {row["mem_available_kib"]} | CPU {row["system_cpu_percent"]}% | thermal {status}',flush=True)
            time.sleep(max(0,min(a.interval-(time.monotonic()-tick),a.seconds-(time.monotonic()-start))))
    except KeyboardInterrupt:
        print("\nStopped by user.")
    finally:
        (directory/"report.json").write_text(json.dumps({"metadata":metadata,"samples":rows,"errors":errors},indent=2),encoding="utf-8")
        if rows:
            with (directory/"samples.csv").open("w",newline="",encoding="utf-8") as f:
                writer=csv.DictWriter(f,fieldnames=list(rows[0]["metrics"]))
                writer.writeheader()
                writer.writerows(x["metrics"] for x in rows)
        print("Saved:",directory.resolve())
if __name__=="__main__":
    main()
