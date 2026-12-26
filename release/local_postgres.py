"""Run an existing test against a fresh, loopback-only Docker PostgreSQL."""
import os
from hashlib import sha256
from pathlib import Path
import platform
import re
import subprocess
import sys
import time
from uuid import uuid4


def main():
    if platform.system() != "Windows":
        return run_fixture(["docker"])

    wsl = ["wsl.exe", "--distribution", "Ubuntu"]
    # Keep a WSL process active while the Windows test runs outside the distro.
    keepalive = subprocess.Popen(
        [*wsl, "--exec", "cat"], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW,
    )
    try:
        return run_fixture([*wsl, "--", "docker"])
    finally:
        # communicate closes stdin, so cat exits on EOF.
        try:
            keepalive.communicate(timeout=5)
        except subprocess.TimeoutExpired:
            keepalive.kill()
            keepalive.wait(timeout=5)


def run_fixture(docker):
    identifier = sha256(str(Path.cwd().resolve()).encode()).hexdigest()[:24]
    name = "token-monitor-release-" + identifier
    label = "org.token-monitor.disposable-test"
    stale = subprocess.run(
        [*docker, "container", "inspect", "--format", '{{ index .Config.Labels "' + label + '" }}', name],
        capture_output=True, text=True, timeout=20,
    )
    if stale.returncode == 0:
        if stale.stdout.strip() != identifier:
            raise RuntimeError("Refusing to replace a container outside this test worktree")
        subprocess.run([*docker, "rm", "--force", name], check=True, timeout=25,
                       stdout=subprocess.DEVNULL)
    password = uuid4().hex
    launch = [
        *docker, "run", "--detach", "--rm", "--pull", "never", "--name", name,
        "--label", label + "=" + identifier,
        "--publish", "127.0.0.1::5432", "--env", "POSTGRES_PASSWORD=" + password,
        "postgres:16-alpine",
    ]
    started = subprocess.run(launch, timeout=45, stdout=subprocess.DEVNULL)
    if started.returncode:
        raise RuntimeError(f"Disposable PostgreSQL launch exited {started.returncode}")
    try:
        port = subprocess.check_output(
            [*docker, "port", name, "5432/tcp"], text=True, timeout=20,
        ).strip()
        match = re.fullmatch(r"127\.0\.0\.1:(\d+)", port)
        if not match:
            raise RuntimeError("PostgreSQL must publish a loopback-only port")
        for _ in range(35):
            health = subprocess.run(
                [*docker, "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
                timeout=10, stdout=subprocess.DEVNULL,
            )
            if health.returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("Disposable PostgreSQL did not start")
        env = os.environ | {
            "TEST_DATABASE_URL": f"postgresql://postgres:{password}@127.0.0.1:{match[1]}/postgres",
        }
        print(f"Using disposable PostgreSQL container {name} on loopback", flush=True)
        return subprocess.run(sys.argv[1:], env=env, timeout=480).returncode
    finally:
        subprocess.run([*docker, "stop", "--time", "2", name], check=True,
                       timeout=25, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    sys.exit(main())
