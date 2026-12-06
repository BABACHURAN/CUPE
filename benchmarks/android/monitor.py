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

def chrome_processes(text, package):
    # Parse per-process blocks, not the aggregate summary.
    out = []
    for block in re.split(r"(?=^\*\* MEMINFO in pid )", text, flags=re.M):
        head = re.search(r"^\*\* MEMINFO in pid (\d+) \[([^\]]+)\]", block, re.M)
        if not head or not (head[2] == package or head[2].startswith(package + ":")):
            continue
        pss = re.search(r"TOTAL PSS:\s*(\d+)", block)
        rss = re.search(r"TOTAL RSS:\s*(\d+)", block)
        if not pss:
            row = re.search(r"^\s*TOTAL\s+(\d+)\s+\d+\s+\d+\s+\d+\s+(\d+)", block, re.M)
            if row:
                pss_value, rss_value = map(int, row.groups())
            else:
                pss_value = rss_value = None
        else:
            pss_value = int(pss[1])
            rss_value = int(rss[1]) if rss else None
        out.append(dict(pid=int(head[1]), name=head[2], pss_kib=pss_value, rss_kib=rss_value))
    return out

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
    p.add_argument("--serial")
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
    cmd=[a.adb]+(["-s",a.serial] if a.serial else [])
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
    metadata={"label":a.label,"package":a.package,"interval_s":a.interval,"duration_s":a.seconds,"started_utc":stamp}
    errors=[]
    def safe(*args):
        try:
            return adb(*args)
        except (RuntimeError,subprocess.TimeoutExpired) as e:
            errors.append({"command":" ".join(args),"error":str(e)})
            return ""
    for name,prop in [("model","ro.product.model"),("soc","ro.soc.model"),("platform","ro.board.platform"),("android","ro.build.version.release")]:
        metadata[name]=safe("shell","getprop",prop).strip() or None
    rows=[]
    previous=None
    start=time.monotonic()
    print("Sampling. Start CUPE tests now. Ctrl+C stops and saves.",flush=True)
    try:
        while time.monotonic()-start<a.seconds:
            tick=time.monotonic()
            mem=fields(safe("shell","cat","/proc/meminfo"))
            cpu=cpu_ticks(safe("shell","cat","/proc/stat"))
            processes=chrome_processes(safe("shell","dumpsys","meminfo",a.package),a.package)
            status,temps=thermal(safe("shell","dumpsys","thermalservice"))
            batt=safe("shell","dumpsys","battery")
            level=re.search(r"^\s*level:\s*(\d+)",batt,re.M)
            plugged=re.findall(r"^\s*(?:AC|USB|Wireless|Dock) powered:\s*(true|false)",batt,re.M)
            def aggregate(key):
                return sum(x[key] for x in processes) if processes and all(x[key] is not None for x in processes) else None
            row={"elapsed_s":round(tick-start,3),"mem_total_kib":mem.get("MemTotal"),"mem_available_kib":mem.get("MemAvailable"),"swap_used_kib":mem["SwapTotal"]-mem["SwapFree"] if "SwapTotal" in mem and "SwapFree" in mem else None,"system_cpu_percent":cpu_percent(previous,cpu),"chrome_pss_kib":aggregate("pss_kib"),"chrome_rss_kib":aggregate("rss_kib"),"chrome_process_count":len(processes),"thermal_status":status,"cpu_c":temps.get("CPU"),"gpu_c":temps.get("GPU"),"battery_c":temps.get("BATTERY"),"skin_c":temps.get("SKIN"),"battery_percent":int(level[1]) if level else None,"powered":("true" in plugged) if plugged else None,"sample_duration_s":round(time.monotonic()-tick,3)}
            previous=cpu
            rows.append({"metrics":row,"processes":processes})
            print(f'{row["elapsed_s"]:6.1f}s | PSS KiB {row["chrome_pss_kib"]} | available KiB {row["mem_available_kib"]} | CPU {row["system_cpu_percent"]}% | thermal {status}',flush=True)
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
