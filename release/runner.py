"""Local release queue. Python 3.11+, Git, and the saved Codex ChatGPT login."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

from codex_cli import MODELS, classify, models

ROOT = Path(__file__).resolve().parent.parent
ATTEMPT_LIMIT = 3  # Initial attempt and two retries.


class Stop(Exception):
    def __init__(self, kind, reason, until=None):
        super().__init__(reason)
        self.pause = {"kind": kind, "reason": reason, "until": until}


def utc():
    return datetime.now(timezone.utc).isoformat()


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def save(path, value):
    with path.with_suffix(".tmp").open("w", encoding="utf-8") as out:
        json.dump(value, out, indent=2)
        out.write("\n")
        out.flush()
        os.fsync(out.fileno())
    path.with_suffix(".tmp").replace(path)


@contextmanager
def exclusive(path):
    with path.open("a+b") as lock:
        if not lock.tell():
            lock.write(b"\0")
            lock.flush()
        lock.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise SystemExit("Another release worker owns this workspace") from exc
        yield


def clean_env():
    keep = (
        "PATH", "HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "SYSTEMROOT", "WINDIR",
        "COMSPEC", "TEMP", "TMP", "TMPDIR", "PATHEXT", "LANG", "LC_ALL", "USER", "USERNAME",
        "XDG_RUNTIME_DIR", "CODEX_HOME", "SSL_CERT_FILE", "SSL_CERT_DIR",
    )
    env = {key: os.environ[key] for key in keep if key in os.environ}
    if os.name == "nt" and os.environ.get("RELEASE_WINDOWS_PATH"):
        env["PATH"] = os.environ["RELEASE_WINDOWS_PATH"] + os.pathsep + env.get("PATH", "")
    env.update(GIT_TERMINAL_PROMPT="0", GIT_LITERAL_PATHSPECS="1", NEXT_TELEMETRY_DISABLED="1")
    return env


def final_message(output):
    final = ""
    for line in output.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if isinstance(event, dict) and event.get("type") == "item.completed":
            message = event.get("item", {})
            if message.get("type") == "agent_message":
                final = message.get("text", "").strip()
    return final


class Runner:
    def __init__(self, root, state_dir):
        self.root = root.resolve()
        self.directory = state_dir.resolve()
        if self.directory.is_relative_to(self.root):
            raise SystemExit("Use a state directory outside the integration worktree")
        self.directory.mkdir(parents=True, exist_ok=True)
        self.path = self.directory / "state.json"
        self.queue = read(self.root / "release/queue.json")
        self.tasks = {task["id"]: task for task in self.queue["tasks"]}
        self.env = clean_env()
        self.available = None
        if len(self.tasks) != len(self.queue["tasks"]) or any(
            not re.fullmatch(r"[A-Z][A-Z0-9-]+", name) for name in self.tasks
        ):
            raise ValueError("Invalid or duplicate task IDs")

    def load(self):
        self.state = read(self.path) if self.path.exists() else {
            "version": 1, "integration": str(self.root), "pause": None,
            "current": None, "astra_approved": [], "tasks": {},
        }
        if self.state["integration"] != str(self.root):
            raise SystemExit("State belongs to a different integration worktree")
        for name, task in self.tasks.items():
            if name not in self.state["tasks"]:
                self.state["tasks"][name] = {
                    "status": task["status"], "reason": task.get("blocker"),
                    "attempts": [], "failures": 0, "evidence": task["evidence"],
                    "commit": None, "commit_tree": None,
                }
            elif not self.state["tasks"][name]["attempts"] and not self.state["tasks"][name].get("reviewed_checkpoint"):
                self.state["tasks"][name].update(status=task["status"], reason=task.get("blocker"),
                                                 evidence=task["evidence"])

    def persist(self):
        save(self.path, self.state)

    def git(self, *args, cwd=None, check=True):
        git = shutil.which("git", path=self.env.get("PATH")) or "git"
        result = subprocess.run(
            [git, "-c", "core.hooksPath=" + str(self.directory / "disabled-hooks"), *args],
            cwd=cwd or self.root, env=self.env, capture_output=True, text=True,
            encoding="utf-8", errors="replace", check=check, timeout=60,
        )
        return result.stdout.strip("\n")

    def record_command(self, attempt, stage, argv, cwd, *, stdin=None, expected=(0,), timeout=600, env=None):
        env = env or self.env
        argv = list(argv)
        argv[0] = shutil.which(argv[0], path=env.get("PATH")) or argv[0]
        prefix = self.directory / "logs" / (attempt["key"] + "-" + stage)
        prefix.parent.mkdir(exist_ok=True)
        out, err = prefix.with_suffix(".out"), prefix.with_suffix(".err")
        entry = {"stage": stage, "argv": [str(arg) for arg in argv], "cwd": str(cwd),
                 "started": utc(), "exit": None, "stdout": str(out), "stderr": str(err)}
        attempt["commands"].append(entry)
        self.persist()
        try:
            with out.open("w", encoding="utf-8") as stdout, err.open("w", encoding="utf-8") as stderr:
                proc = subprocess.run(
                    argv, cwd=cwd, env=env, stdout=stdout, stderr=stderr,
                    input=stdin if stdin is not None else "", text=True, encoding="utf-8",
                    errors="replace", timeout=timeout, check=False,
                )
            entry["exit"] = proc.returncode
        except (OSError, subprocess.TimeoutExpired) as exc:
            entry["error"] = str(exc)
            raise RuntimeError(f"{stage}: {exc}") from exc
        finally:
            entry["ended"] = utc()
            self.persist()
        output = out.read_text(encoding="utf-8", errors="replace")
        errors = err.read_text(encoding="utf-8", errors="replace")
        if stage in ("edit", "review"):
            usage, pause = classify(output, errors)
            entry["usage"] = usage
            self.persist()
            if pause:
                raise Stop(pause["kind"], f"Codex reported {pause['kind']}", pause.get("until"))
            if entry["exit"] == 0 and not usage:
                raise RuntimeError(f"{stage} finished without a turn.completed event")
        if expected is not None and entry["exit"] not in expected:
            raise RuntimeError(f"{stage} exited {entry['exit']}; see {err} and {out}")
        return output + errors

    def codex(self, task, attempt, role):
        program = shutil.which("codex", path=self.env.get("PATH"))
        if not program:
            raise Stop("dependency", "Codex CLI is unavailable on PATH")
        if self.available is None:
            result = self.record_command(attempt, "login", [program, "login", "status"],
                                         self.root, expected=None, timeout=25)
            if attempt["commands"][-1]["exit"] != 0 or "Logged in using ChatGPT" not in result:
                raise Stop("authentication", "A saved Codex ChatGPT login is required")
            self.available = models(program, self.root, self.env,
                                    self.directory / "logs" / "model-discovery.err")
            self.state["supported_models"] = self.available
            self.persist()
        if role == "escalation" and task["id"] not in self.state["astra_approved"]:
            raise ValueError("Astra requires explicit approval for this task")
        model = MODELS[role]
        if model not in self.available:
            raise ValueError(f"Requested model {model} is unavailable")
        attempt["model"] = model
        return [
            program, "-a", "never", "exec", "--ignore-user-config", "--ephemeral",
            "--color", "never", "--json", "-m", model,
            "-c", 'model_provider="openai"', "-c", 'forced_login_method="chatgpt"',
            "-c", "sandbox_workspace_write.network_access=false",
        ]

    def worktree(self, task, item):
        branch = "release/task-" + task["id"].lower()
        configured = os.environ.get("TOKEN_MONITOR_BUILD_WORKTREES") if task.get("build") else None
        path = Path(item.get("worktree") or (Path(configured) if configured else
                    self.directory / "worktrees") / task["id"].lower()).resolve()
        if path.is_relative_to(self.root):
            raise Stop("safety", "A task worktree must be outside the integration checkout")
        item["worktree"] = str(path)
        if not item.get("base"):
            dependency_commits = [self.state["tasks"][name]["commit"] for name in task["dependencies"]
                                  if self.state["tasks"][name]["commit"]]
            integration = self.git("rev-parse", "HEAD")
            for commit in dependency_commits:
                try:
                    self.git("merge-base", "--is-ancestor", commit, integration)
                except subprocess.CalledProcessError as exc:
                    raise ValueError(f"Prerequisite {commit} needs authorized integration") from exc
            item["base"] = integration
            self.persist()
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            self.git("worktree", "add", "-b", branch, str(path), item["base"])
        if (self.git("branch", "--show-current", cwd=path) != branch or
                self.git("rev-parse", "--show-toplevel", cwd=path).replace("\\", "/").casefold()
                != path.as_posix().casefold()):
            raise Stop("safety", f"Unexpected worktree binding for {task['id']}")
        return path

    def dependencies(self, task, path, attempt):
        if not task.get("node"):
            return
        destination = path / "node_modules"
        physical = task.get("build") or (task.get("role") and not task.get("proposal"))
        if destination.exists() and not physical:
            return
        source = os.environ.get("TOKEN_MONITOR_NODE_MODULES")
        if not source or not Path(source).is_dir():
            raise Stop("dependency", "Set TOKEN_MONITOR_NODE_MODULES to an installed dependency directory")
        source = Path(source).resolve()
        if physical:
            if destination.exists() and destination.resolve() != destination:
                raise ValueError("Build and coding worktrees require physical node_modules")
            marker = destination / ".token-monitor-dependencies"
            if marker.exists():
                return
            if os.name == "nt":
                self.record_command(attempt, "copy-dependencies",
                                    ["robocopy", str(source), str(destination), "/E", "/XJ", "/MT:6",
                                     "/R:1", "/W:1", "/NFL", "/NDL", "/NP"], path,
                                    expected=tuple(range(8)), timeout=600)
            else:
                shutil.copytree(source, destination, symlinks=True, dirs_exist_ok=True)
            marker.touch()
            return
        if os.name == "nt":
            env = self.env | {"TM_LINK": str(destination), "TM_TARGET": str(source)}
            shell = shutil.which("powershell.exe", path=env.get("PATH")) or "powershell.exe"
            subprocess.run([shell, "-NoProfile", "-NonInteractive", "-Command",
                            "New-Item -ItemType Junction -Path $env:TM_LINK -Target $env:TM_TARGET "
                            "-ErrorAction Stop | Out-Null"], env=env, check=True, timeout=30)
        else:
            destination.symlink_to(source, target_is_directory=True)

    def command(self, spec, stage, path, attempt):
        argv = [sys.executable if arg == "$python" else arg for arg in spec["argv"]]
        env = self.env.copy()
        if spec.get("chrome"):
            chrome = os.environ.get("TEST_CHROME_PATH")
            if not chrome or not Path(chrome).is_file():
                raise ValueError("Set TEST_CHROME_PATH to a local Chrome executable")
            env["TEST_CHROME_PATH"] = chrome
        result = self.record_command(attempt, stage, argv, path, expected=(spec.get("exit", 0),),
                                     timeout=spec.get("timeout", 600), env=env)
        if spec.get("contains") and spec["contains"] not in result:
            raise RuntimeError(f"{stage} did not produce its expected message")

    def scope(self, task, path):
        for config in (path / ".env", *path.glob(".env*.local")):
            if config.exists() or config.is_symlink():
                raise Stop("safety", f"Unexpected runtime credentials file in {task['id']}: {config.name}")
        raw = self.git("status", "--porcelain=v1", "-z", "--untracked-files=all",
                       "--no-renames", cwd=path)
        paths = sorted(record[3:] for record in raw.split("\0") if record)
        if not paths:
            raise RuntimeError(f"{task['id']} produced no scoped changes")
        if set(paths) != set(task["files"]):
            raise Stop("safety", f"{task['id']} changed unexpected files or omitted expected files: {paths}")
        for name in paths:
            target = path / name
            if target.is_symlink() or not target.is_file() or not target.resolve().is_relative_to(path):
                raise Stop("safety", f"Unsafe output file: {name}")
        return paths

    def checked_commit(self, task, item, path):
        head = self.git("rev-parse", "HEAD", cwd=path)
        if head == item["base"]:
            return None
        if not item["commit_tree"]:
            raise Stop("safety", f"Unexpected commit on {task['id']}")
        tree = self.git("rev-parse", "HEAD^{tree}", cwd=path)
        parent = self.git("rev-parse", "HEAD^", cwd=path)
        dirty = self.git("status", "--porcelain", cwd=path)
        if tree != item["commit_tree"] or parent != item["base"] or dirty:
            raise Stop("safety", f"Unexpected task commit or worktree changes for {task['id']}")
        return head

    def execute(self, task, item, attempt):
        path = self.worktree(task, item)
        recovered = self.checked_commit(task, item, path)
        if recovered:
            return recovered
        self.dependencies(task, path, attempt)
        if not item.get("reproduced"):
            if self.git("status", "--porcelain", cwd=path):
                raise Stop("safety", f"Dirty worktree before reproduction for {task['id']}")
            if task.get("reproduce"):
                self.command(task["reproduce"], "reproduce", path, attempt)
            item["reproduced"] = True
            self.persist()
        role = task.get("role")
        if role and not item.get("edited"):
            base_command = self.codex(task, attempt, role)
            prompt = (
                "Make exactly one focused local change. Read the relevant source first. "
                "Change only these paths: " + ", ".join(task["files"]) + ". "
                "Do not stage, commit, push, use network tools, access credentials, "
                "operate on payment systems, or run tests against external services.\n\n"
                + task["instruction"]
            )
            if task.get("proposal"):
                from pilot_check import apply_proposal
                result = self.record_command(
                    attempt, "edit", base_command + ["-s", "read-only", "-C", str(path), "-"],
                    path, stdin=task["proposal"], timeout=180,
                )
                apply_proposal(path, final_message(result))
            else:
                self.record_command(attempt, "edit",
                                    base_command + ["-s", "workspace-write", "-C", str(path), "-"],
                                    path, stdin=prompt, timeout=300)
            self.scope(task, path)
            item["edited"] = True
            self.persist()
        if role:
            self.scope(task, path)
        for index, spec in enumerate(task["checks"]):
            self.command(spec, f"check-{index + 1}", path, attempt)
        self.record_command(attempt, "diff-check", ["git", "diff", "--check", "HEAD"], path)
        if not role:
            if self.git("status", "--porcelain", cwd=path):
                raise Stop("safety", f"Verification changed files for {task['id']}")
            return None
        # Separate read-only reviewer. The pilot uses a deterministic exact-diff contract.
        if task.get("review"):
            self.command(task["review"], "read-only-review", path, attempt)
        else:
            base_command = self.codex(task, attempt, role)
            result = self.record_command(
                attempt, "review", base_command + ["-s", "read-only", "-C", str(path), "-"], path,
                stdin=("Review the uncommitted changes against this requirement: " + task["instruction"]
                       + "\nInspect git diff. Do not edit files or use external services. "
                       "Respond with exactly APPROVED if correct and within scope, otherwise list findings."),
            )
            if final_message(result) != "APPROVED":
                item["edited"] = False
                raise RuntimeError("Independent review did not approve the change")
        self.scope(task, path)
        self.git("add", "--", *task["files"], cwd=path)
        item["commit_tree"] = self.git("write-tree", cwd=path)
        self.persist()
        self.record_command(attempt, "commit",
                            ["git", "-c", "core.hooksPath=" + str(self.directory / "disabled-hooks"),
                             "-c", "commit.gpgsign=false", "commit", "-m", task["commit_message"]],
                            path, timeout=60)
        return self.checked_commit(task, item, path)

    def attempt(self, task):
        item = self.state["tasks"][task["id"]]
        attempt = {"key": f"{task['id']}-{len(item['attempts']) + 1:02}",
                   "started": utc(), "commands": []}
        item["attempts"].append(attempt)
        item["status"] = "RUNNING"
        self.state["current"] = task["id"]
        self.persist()
        try:
            item["commit"] = self.execute(task, item, attempt)
            item.update(status="VERIFIED", reason=None)
        except Stop as exc:
            item.update(status="READY", reason=str(exc))
            self.state["pause"] = exc.pause
        except ValueError as exc:
            item.update(status="BLOCKED", reason=str(exc))
        except (RuntimeError, OSError, subprocess.SubprocessError) as exc:
            item["failures"] += 1
            item["status"] = "BLOCKED" if item["failures"] >= ATTEMPT_LIMIT else "READY"
            item["reason"] = str(exc)
            if not item.get("commit_tree"):
                item["edited"] = False
        finally:
            attempt.update(ended=utc(), result=item["status"], reason=item["reason"])
            self.state["current"] = None
            self.persist()
        print(f"{task['id']}: {item['status']} {item['reason'] or item['commit'] or ''}", flush=True)
        self.report()

    def run(self, pilot_only):
        current = self.state["current"]
        if current:
            item = self.state["tasks"][current]
            item["attempts"][-1].update(ended=utc(), result="INTERRUPTED")
            item["failures"] += 1
            if item["failures"] >= ATTEMPT_LIMIT and not item.get("commit_tree"):
                item.update(status="BLOCKED", reason="Interrupted attempt exhausted retry budget")
            else:
                item.update(status="READY", reason="Recovered an interrupted attempt")
            self.state["current"] = None
            self.persist()
        while True:
            stop = self.directory / "stop"
            if stop.exists():
                stop.unlink()
                print("Stopped locally", flush=True)
                break
            if (self.directory / "pause").exists():
                print("Paused locally", flush=True)
                break
            pause = self.state["pause"]
            if pause:
                if not pause.get("until"):
                    print(f"Paused: {pause['reason']}", flush=True)
                    break
                remaining = (datetime.fromisoformat(pause["until"]) - datetime.now(timezone.utc)).total_seconds()
                if remaining > 0:
                    print(f"Paused until {pause['until']}: {pause['reason']}", flush=True)
                    time.sleep(min(remaining, 60))
                    continue
                self.state["pause"] = None
                self.persist()
            pilot = self.tasks[self.queue["pilot"]]
            pilot_status = self.state["tasks"][pilot["id"]]["status"]
            if pilot_status != "VERIFIED":
                if pilot_status == "READY":
                    self.attempt(pilot)
                    continue
                break
            if pilot_only:
                break
            candidates = []
            for task in self.tasks.values():
                item = self.state["tasks"][task["id"]]
                if item["status"] != "READY":
                    continue
                dependencies = [self.state["tasks"][name]["status"] for name in task["dependencies"]]
                if "BLOCKED" in dependencies:
                    item.update(status="BLOCKED", reason="A prerequisite is blocked")
                elif all(status == "VERIFIED" for status in dependencies):
                    candidates.append(task)
            if not candidates:
                for task in self.tasks.values():
                    item = self.state["tasks"][task["id"]]
                    if item["status"] == "READY":
                        blocked = [name for name in task["dependencies"]
                                   if self.state["tasks"][name]["status"] != "VERIFIED"]
                        item.update(status="BLOCKED", reason="Unverified prerequisites: " + ", ".join(blocked))
                self.persist()
                break
            self.persist()
            self.attempt(min(candidates, key=lambda task: (task["priority"], task["id"])))
        self.report()

    def report(self):
        lines = ["# Token Monitor release status", "", f"Updated {utc()}", ""]
        if self.state["pause"]:
            lines += ["Pipeline paused. " + self.state["pause"]["reason"], ""]
        supervisor = self.directory / "supervisor-checks.json"
        if supervisor.is_file():
            lines += [f"[Supervisor verification exit codes and logs](<{supervisor.as_posix()}>)", ""]
        pilot = self.state["tasks"][self.queue["pilot"]]
        lines += [f"Pilot **{pilot['status']}**", "", "| Priority | Verified | Ready | Running | Blocked |",
                  "|---|---:|---:|---:|---:|"]
        for level in range(6):
            group = [self.state["tasks"][task["id"]]["status"] for task in self.tasks.values()
                     if task["priority"] == level and task["id"] != self.queue["pilot"]]
            counts = " | ".join(str(group.count(status)) for status in ("VERIFIED", "READY", "RUNNING", "BLOCKED"))
            lines.append(f"| P{level} | {counts} |")
        public = self.directory / "production-public-check.json"
        if public.is_file():
            snapshot = read(public)
            lines += ["", "## Read-only production check", "",
                      f"[Public response evidence](<{public.as_posix()}>) at {snapshot['checked_at']}."]
            if snapshot.get("http_status") == 200:
                lines += [f"The anonymous billing route returned HTTP 200 and enabled={snapshot.get('enabled')}. "
                          "The recorded plan prices are public configuration. Payment settlement "
                          "is exercised only by the isolated fixture suite."]
        lines += ["", "## Task evidence", ""]
        for name, task in self.tasks.items():
            item = self.state["tasks"][name]
            lines.append(f"- **{name} · {item['status']}** {task['title']}")
            if item["commit"]:
                lines.append(f"  - Commit `{item['commit']}`")
            if item["reason"]:
                lines.append(f"  - {item['reason']}")
            for entry in item["evidence"]:
                lines.append(f"  - {entry}")
            for attempt in item["attempts"]:
                if attempt.get("model"):
                    lines.append(f"  - {attempt['key']} model `{attempt['model']}`")
                for step in attempt["commands"]:
                    suffix = f"; token usage `{json.dumps(step['usage'])}`" if step.get("usage") else ""
                    lines.append(f"  - {attempt['key']} {step['stage']} exit `{step['exit']}`{suffix}. "
                                 f"[stdout](<{Path(step['stdout']).as_posix()}>) · "
                                 f"[stderr](<{Path(step['stderr']).as_posix()}>)")
        open_tasks = [task for task in self.tasks.values()
                      if self.state["tasks"][task["id"]]["status"] != "VERIFIED"]
        next_task = min(open_tasks, key=lambda task: (self.state["tasks"][task["id"]]["status"] == "BLOCKED",
                                                     task["priority"], task["id"]), default=None)
        lines += ["", "## Release decision", "",
                  ("**HOLD.** Release checklist has unresolved gates." if open_tasks else
                   "**Checklist verified.** Check the recorded deployment authorization before rollout."), ""]
        if next_task:
            lines += [f"Next task **{next_task['id']}**. {next_task['title']}", ""]
        authorization_path = self.directory / "production-authorization.json"
        authorization = read(authorization_path) if authorization_path.is_file() else {}
        rollout = ("Production push/deployment is already conditionally authorized after the release gates pass. "
                   "No repeat approval is needed. " if authorization.get("status") == "AUTHORIZED_CONDITIONALLY"
                   else "A production rollout requires separate authorization. ")
        lines += [rollout + "Record the prior Vercel "
                  "deployment and the billing configuration before rollout. If verification fails, "
                  "restore the prior known-good deployment and verify checkout on the served build. "
                  "If checkout must pause, use a verified checkout-disabled deployment; an environment "
                  "edit alone does not change an existing build. Keep RPC access, existing orders, "
                  "and paid entitlements available for reconciliation. Review migration compatibility "
                  "before any database rollback or replay.", ""]
        path = self.directory / "report.md"
        path.with_suffix(".tmp").write_text("\n".join(lines), encoding="utf-8")
        path.with_suffix(".tmp").replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", type=Path, default=ROOT.parent / (ROOT.name + "-state"))
    parser.add_argument("action", choices=["run", "pilot", "status", "pause", "resume", "resume-state",
                                           "stop-request", "approve-astra", "requeue"])
    parser.add_argument("task", nargs="?")
    args = parser.parse_args()
    runner = Runner(ROOT, args.state)
    flag = runner.directory / "pause"
    if args.action == "stop-request":
        (runner.directory / "stop").touch()
        return
    if args.action == "pause":
        flag.touch()
        print("Pause requested; the current task may finish")
        return
    if args.action == "status":
        runner.load()
        print(json.dumps(runner.state, indent=2))
        print(f"Dashboard: {runner.directory / 'report.md'}")
        return
    common = Path(runner.git("rev-parse", "--path-format=absolute", "--git-common-dir"))
    with exclusive(common / "token-monitor-release.lock"), exclusive(runner.directory / "worker.lock"):
        runner.load()
        if args.action == "approve-astra":
            if args.task not in runner.tasks or runner.tasks[args.task].get("role") != "escalation":
                parser.error("Specify a task explicitly assigned to Astra")
            if args.task not in runner.state["astra_approved"]:
                runner.state["astra_approved"].append(args.task)
            item = runner.state["tasks"][args.task]
            if item["status"] == "BLOCKED" and item["reason"] == "Astra requires explicit approval for this task":
                item.update(status="READY", reason=None)
        if args.action == "requeue":
            if args.task not in runner.tasks or runner.tasks[args.task]["status"] != "READY":
                parser.error("Specify a task with executable checks and a READY queue definition")
            item = runner.state["tasks"][args.task]
            if item["status"] != "BLOCKED":
                parser.error("Only blocked tasks can be requeued")
            item["evidence"].append(f"Requeued {utc()} after reviewing blocker: {item['reason']}")
            item.update(status="READY", reason=None, failures=0)
        if args.action in ("resume", "resume-state"):
            pause = runner.state["pause"]
            if pause and pause["kind"] == "safety":
                raise SystemExit("Resolve the safety issue and review state before resuming")
            if pause and pause.get("until") and datetime.fromisoformat(pause["until"]) > datetime.now(timezone.utc):
                raise SystemExit("Codex reset time has not arrived")
            runner.state["pause"] = None
            flag.unlink(missing_ok=True)
        runner.persist()
        if args.action in ("run", "pilot", "resume"):
            if os.name == "nt":
                from windows_job import contain_worker
                contain_worker()
            runner.run(pilot_only=args.action == "pilot")
        else:
            runner.report()


if __name__ == "__main__":
    main()
