#!/bin/sh
set -eu
repo_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
config_dir=$HOME/.config/token-monitor-release
unit_dir=$HOME/.config/systemd/user
lib_dir=$HOME/.local/lib/token-monitor-release
test -f "$config_dir/service.env" || {
    echo "Create $config_dir/service.env using release/README.md first" >&2
    exit 1
}
install -d -m 700 "$lib_dir" "$unit_dir"
install -m 600 "$repo_dir/supervise.py" "$lib_dir/supervise.py"
install -m 644 "$repo_dir/token-monitor-release.service" "$unit_dir/token-monitor-release.service"
systemd-analyze --user verify "$unit_dir/token-monitor-release.service"
systemctl --user daemon-reload
systemctl --user enable --now token-monitor-release.service
