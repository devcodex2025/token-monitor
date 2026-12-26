"""Run an existing test against a fresh, loopback-only Docker PostgreSQL."""
import os
import platform
import re
import subprocess
import sys
import time
from uuid import uuid4


def main():
    docker = ["docker"]
    if platform.system() == "Windows":
        docker = ["wsl.exe", "--distribution", "Ubuntu", "--", "docker"]
    name = "token-monitor-release-" + uuid4().hex
    password = uuid4().hex
    launch = [
        *docker, "run", "--detach", "--rm", "--pull", "never", "--name", name,
        "--label", "org.token-monitor.disposable-test=true",
        "--publish", "127.0.0.1::5432", "--env", "POSTGRES_PASSWORD=" + password,
        "postgres:16-alpine",
    ]
    subprocess.run(launch, check=True, timeout=45, stdout=subprocess.DEVNULL)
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
