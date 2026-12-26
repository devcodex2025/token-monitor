"""Check the documented horizons and independently verify the pilot diff."""
from pathlib import Path
import re
import subprocess
import sys

OLD = "1h/6h/24h/7d"


def schedule(root):
    report = (root / "lib/signalReport.ts").read_text(encoding="utf-8")
    hours = [int(value) for value in re.search(r"horizons = \[([\d, ]+)\]", report)[1].split(",")]
    return "/".join(f"{hour // 24}d" if hour > 24 and hour % 24 == 0 else f"{hour}h" for hour in hours)


def corrected(matrix, horizons):
    row = next(line for line in matrix.splitlines() if line.startswith("- REQ-17:"))
    if f", {OLD})" not in row:
        raise RuntimeError("Pilot expects the original REQ-17 documentation")
    return matrix.replace(row, row.replace(f", {OLD})", f", {horizons})"), 1)


def apply_proposal(root, proposal):
    horizons = schedule(root)
    if proposal != horizons:
        raise RuntimeError("Codex proposal did not match the independently derived schedule")
    target = root / "FEATURE_MATRIX.md"
    with target.open("r", encoding="utf-8", newline="") as source:
        matrix = source.read()
    updated = corrected(matrix, horizons)
    temporary = target.with_suffix(".pilot.tmp")
    with temporary.open("w", encoding="utf-8", newline="") as output:
        output.write(updated)
    temporary.replace(target)


def main():
    matrix = Path("FEATURE_MATRIX.md").read_text(encoding="utf-8")
    horizons = schedule(Path.cwd())
    row = next(line for line in matrix.splitlines() if line.startswith("- REQ-17:"))
    if f", {horizons})" not in row:
        sys.exit(f"REQ-17 schedule differs from lib/signalReport.ts: expected {horizons}")
    if "--review" in sys.argv:
        original = subprocess.check_output(["git", "show", "HEAD:FEATURE_MATRIX.md"], encoding="utf-8")
        if matrix != corrected(original, horizons):
            sys.exit("Pilot review rejected a change outside the REQ-17 horizon list")
        print("Read-only review verified the exact scoped documentation diff")
    else:
        print(f"REQ-17 schedule matches implementation: {horizons}")


if __name__ == "__main__":
    main()
