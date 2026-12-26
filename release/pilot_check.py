"""Check the documented horizons and independently verify the pilot diff."""
from pathlib import Path
import re
import subprocess
import sys


matrix = Path("FEATURE_MATRIX.md").read_text(encoding="utf-8")
report = Path("lib/signalReport.ts").read_text(encoding="utf-8")
hours = [int(value) for value in re.search(r"horizons = \[([\d, ]+)\]", report)[1].split(",")]
horizons = "/".join(f"{hour // 24}d" if hour > 24 and hour % 24 == 0 else f"{hour}h" for hour in hours)
row = next(line for line in matrix.splitlines() if line.startswith("- REQ-17:"))
if f"({horizons})" not in row:
    sys.exit(f"REQ-17 schedule differs from lib/signalReport.ts: expected {horizons}")

if "--review" in sys.argv:
    original = subprocess.check_output(["git", "show", "HEAD:FEATURE_MATRIX.md"], encoding="utf-8")
    original_row = next(line for line in original.splitlines() if line.startswith("- REQ-17:"))
    expected = original.replace(original_row, original_row.replace("(1h/6h/24h/7d)", f"({horizons})"))
    if matrix != expected:
        sys.exit("Pilot review rejected a change outside the REQ-17 horizon list")
    print("Read-only review verified the exact scoped documentation diff")
else:
    print(f"REQ-17 schedule matches implementation: {horizons}")

