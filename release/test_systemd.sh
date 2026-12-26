#!/bin/sh
# Use an isolated worker to simulate a crash under the real user manager.
set -eu
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
tmp=$(mktemp -d)
unit=token-monitor-recovery-$(basename "$tmp" | tr -cd '[:alnum:]')
cat > "$tmp/fixture.py" <<'PY'
from pathlib import Path
import os
import sys

assert sys.argv[1:] == ["run"]
checkpoint = Path(__file__).with_name("checkpoint")
if not checkpoint.exists():
    checkpoint.write_text("in progress")
    os._exit(77)
assert checkpoint.read_text() == "in progress"
checkpoint.write_text("resumed")
PY
systemd-run --user --wait --unit "$unit" --property Restart=on-failure \
    --property RestartSec=1 \
    --setenv RELEASE_PYTHON=/usr/bin/python3 --setenv "RELEASE_RUNNER=$tmp/fixture.py" \
    /usr/bin/python3 -B "$repo_dir/supervise.py"
test "$(cat "$tmp/checkpoint")" = resumed
journalctl --user -u "$unit.service" --no-pager
echo "systemd restarted the failed worker and recovered its checkpoint"
rm -- "$tmp/fixture.py" "$tmp/checkpoint"
rmdir -- "$tmp"
