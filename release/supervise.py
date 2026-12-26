"""Launch the queue from Linux systemd, including the Windows CLI on WSL."""
import os
import signal
import subprocess
import sys

python = os.environ["RELEASE_PYTHON"]
runner = os.environ["RELEASE_RUNNER"]
command = [python, "-B", runner]
# Optional native/interop boundary. These are Windows paths for an .exe.
extra = os.environ.get("RELEASE_STATE")
if extra:
    command.extend(["--state", extra])

if python.lower().endswith(".exe"):
    # systemd's user manager supplies a Linux PATH. WSL appends this Windows
    # account's Windows PATH for login shells, but not automatically for units.
    os.environ["WSLENV"] = (os.environ.get("WSLENV", "") +
                             ":TOKEN_MONITOR_NODE_MODULES:TOKEN_MONITOR_BUILD_WORKTREES"
                             ":TEST_CHROME_PATH:RELEASE_WINDOWS_PATH").strip(":")
    if not os.environ.get("RELEASE_WINDOWS_PATH"):
        raise SystemExit("Set RELEASE_WINDOWS_PATH for the Windows worker")

action = sys.argv[1] if len(sys.argv) > 1 else "run"
if action != "run":
    sys.exit(subprocess.call([*command, action, *sys.argv[2:]]))

child = subprocess.Popen([*command, "run"])


def stop(_signal, _frame):
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    subprocess.run([*command, "stop-request"], timeout=20, check=False)


signal.signal(signal.SIGTERM, stop)
sys.exit(child.wait())
