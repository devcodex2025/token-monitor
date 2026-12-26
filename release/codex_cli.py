"""Codex account, model discovery and structured usage-limit handling."""
import datetime as dt
import json
import queue
import re
import subprocess
import threading

MODELS = {
    "triage": "gpt-6-luna",
    "ui": "gpt-6.1-terra",
    "implementation": "gpt-6.2-sol",
    "escalation": "gpt-6.3-astra",
}


def models(program, cwd, env, output):
    messages = queue.Queue()
    with output.open("w", encoding="utf-8") as log:
        proc = subprocess.Popen(
            [program, "app-server", "--stdio"], cwd=cwd, env=env,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log,
            text=True, encoding="utf-8", errors="replace",
        )

        def read():
            for line in proc.stdout:
                messages.put(line)
            messages.put(None)

        thread = threading.Thread(target=read, daemon=True)
        thread.start()
        try:
            requests = [
                {"id": 0, "method": "initialize", "params": {
                    "clientInfo": {"name": "token-monitor-release", "version": "1"},
                }},
                {"method": "initialized"},
                {"id": 1, "method": "model/list", "params": {"limit": 100}},
            ]
            for request in requests:
                proc.stdin.write(json.dumps(request) + "\n")
            proc.stdin.flush()
            deadline = dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=25)
            while True:
                remaining = (deadline - dt.datetime.now(dt.timezone.utc)).total_seconds()
                try:
                    line = messages.get(timeout=max(0, remaining))
                except queue.Empty as exc:
                    raise RuntimeError("Codex model discovery timed out") from exc
                if line is None:
                    raise RuntimeError("Codex model discovery closed before returning models")
                event = json.loads(line)
                if event.get("id") == 1:
                    if "result" not in event:
                        raise RuntimeError("Codex model/list failed")
                    return sorted(item["id"] for item in event["result"]["data"])
        finally:
            proc.terminate()
            proc.wait(timeout=10)
            thread.join(timeout=1)


def classify(stdout, stderr):
    usage, errors = [], []
    for line in stdout.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if not isinstance(event, dict):
            continue
        if event.get("type") == "turn.completed":
            usage.append(event.get("usage", {}))
        if event.get("type") in ("error", "turn.failed"):
            error = event.get("error", event)
            errors.append(error if isinstance(error, dict) else {"message": str(error)})
        item = event.get("item", {})
        if item.get("type") == "error":
            errors.append(item)
    message = "\n".join(str(error.get("message", "")) for error in errors) + "\n" + stderr
    if re.search(r"\b(?:401 Unauthorized|authentication failed|invalid_grant|not logged in|"
                 r"refresh token (?:is invalid|has already been used)|please (?:log|sign) in)\b", message, re.I):
        return usage, {"kind": "authentication"}
    if not re.search(r"usage limit|usage_limit_reached|quota exceeded|insufficient_quota|"
                     r"out of credits|429 Too Many Requests", message, re.I):
        return usage, None
    now = dt.datetime.now(dt.timezone.utc)
    reset = None
    for error in errors:
        timestamp = error.get("resets_at") or error.get("reset_at")
        seconds = error.get("resets_in_seconds") or error.get("retry_after_seconds")
        try:
            if isinstance(timestamp, (float, int)):
                reset = dt.datetime.fromtimestamp(timestamp, dt.timezone.utc)
            elif timestamp:
                reset = dt.datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
            elif isinstance(seconds, (float, int)):
                reset = now + dt.timedelta(seconds=seconds)
            if reset and (reset.tzinfo is None or reset <= now):
                reset = None
            if reset:
                break
        except (ValueError, OverflowError, OSError, TypeError):
            continue
    if not reset:
        match = re.search(r"(?:resets? at|try again at)\s+(\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d))", message, re.I)
        if match:
            try:
                parsed = dt.datetime.fromisoformat(match[1].replace("Z", "+00:00"))
                reset = parsed if parsed > now else None
            except ValueError:
                pass
    return usage, {"kind": "quota", "until": reset.isoformat() if reset else None}
