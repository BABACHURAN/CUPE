"""Synthetic fixtures based on Android global meminfo and ps output layouts."""
import unittest
from monitor import chrome_processes, process_inventory, coverage

PKG = "com.android.chrome"
PS = """USER PID PPID VSZ RSS WCHAN ADDR S NAME
u0_a206 100 1 0 0 0 0 S com.android.chrome
u0_a206 101 1 0 0 0 0 S com.android.chrome_zygote
u0_i0 102 101 0 0 0 0 S com.android.chrome:sandboxed_process0:org.chromium.content.app.SandboxedProcessService0:0
u0_a206 103 1 0 0 0 0 S com.android.chrome:privileged_process0
u0_a207 104 1 0 0 0 0 S com.android.chrome.other
"""
DUMP = """Total RSS by process:
    130,864K: com.android.chrome (pid 100 / activities)
    30,508K: com.android.chrome_zygote (pid 101)
    74,472K: com.android.chrome:sandboxed_process0:org.chromium.content.app.SandboxedProcessService0:0 (pid 102)
    103,112K: com.android.chrome:privileged_process0 (pid 103)
    99K: com.android.chrome.other (pid 104)
Total RSS by OOM adjustment:
      999K: com.android.chrome (pid 100)
Total PSS by process:
    148,988K: com.android.chrome (pid 100 / activities)
    4,715K: com.android.chrome_zygote (pid 101)
    55,195K: com.android.chrome:sandboxed_process0:org.chromium.content.app.SandboxedProcessService0:0 (pid 102)
    66,347K: com.android.chrome:privileged_process0 (pid 103)
Total PSS by OOM adjustment:
      999K: com.android.chrome (pid 100)
"""

class MonitorTest(unittest.TestCase):
    def test_four_processes_and_no_double_count(self):
        inventory = process_inventory(PS, PKG)
        self.assertEqual(set(inventory), {100,101,102,103})
        rows, sections = chrome_processes(DUMP, PKG)
        self.assertEqual(len(rows), 4)
        self.assertEqual(sum(r["pss_kib"] for r in rows), 275245)
        self.assertEqual(sum(r["rss_kib"] for r in rows), 338956)
        c = coverage(rows, sections, inventory, inventory)
        self.assertTrue(c["pss"]["complete"])
        self.assertTrue(c["rss"]["complete"])

    def test_missing_and_changing_processes(self):
        inv = process_inventory(PS, PKG)
        rows, sections = chrome_processes(DUMP.replace("    4,715K: com.android.chrome_zygote (pid 101)\n",""), PKG)
        c = coverage(rows, sections, inv, inv)
        self.assertFalse(c["pss"]["complete"])
        self.assertEqual(c["pss"]["missing_pids"], [101])
        self.assertTrue(c["rss"]["complete"])
        self.assertFalse(coverage(rows, sections, inv, {100:PKG})["rss"]["complete"])
        self.assertFalse(coverage(rows, sections, None, inv)["rss"]["complete"])

    def test_missing_heading(self):
        inv = process_inventory(PS, PKG)
        rows, sections = chrome_processes(DUMP.replace("Total PSS by process:", "Other section:"), PKG)
        self.assertFalse(coverage(rows, sections, inv, inv)["pss"]["complete"])
        self.assertIsNone(process_inventory("", PKG))

if __name__ == "__main__":
    unittest.main()
