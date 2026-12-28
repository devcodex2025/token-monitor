"""Offline plan/apply for adopting committed reviewed release checkpoints."""
import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import subprocess

from runner import exclusive, read, save


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def git(root, *args):
    return subprocess.run(["git", *args], cwd=root, check=True, capture_output=True,
                          text=True, encoding="utf-8").stdout.strip()


def build_plan(root, directory):
    root, directory = root.resolve(), directory.resolve()
    state_path = directory / "state.json"
    state = read(state_path)
    if Path(state["integration"]).resolve() != root:
        raise ValueError("State belongs to a different integration worktree")
    if state.get("current") or any(t["status"] == "RUNNING" for t in state["tasks"].values()):
        raise ValueError("Cannot reconcile an active attempt")
    if git(root, "status", "--porcelain"):
        raise ValueError("Integration checkout must be clean")
    queue_path = root / "release/queue.json"
    queue = read(queue_path)
    changes = []
    for task in queue["tasks"]:
        target = task.get("checkpoint_status", task["status"])
        if target not in ("VERIFIED", "BLOCKED"):
            raise ValueError("Queue has nonterminal work: " + task["id"])
        old = state["tasks"].get(task["id"])
        if not old or old["status"] != target:
            if not task.get("evidence"):
                raise ValueError("Checkpoint has no evidence: " + task["id"])
            changes.append({"task": task["id"], "before": old["status"] if old else None,
                            "after": target, "commit": None})
    # Find the latest transition to VERIFIED in committed queue history, rather
    # than attributing all historical work to the newest documentation commit.
    pending = {c["task"]: c for c in changes if c["after"] == "VERIFIED"}
    for commit in git(root, "rev-list", "--first-parent", "HEAD", "--", "release/queue.json").splitlines():
        snapshot = json.loads(git(root, "show", commit + ":release/queue.json"))
        tasks = {t["id"]: t for t in snapshot["tasks"]}
        for name in list(pending):
            entry = tasks.get(name)
            if entry and entry.get("checkpoint_status", entry["status"]) == "VERIFIED":
                pending[name]["commit"] = commit
            else:
                if not pending[name]["commit"]:
                    raise ValueError("Uncommitted verified checkpoint: " + name)
                del pending[name]
        if not pending:
            break
    if any(c["after"] == "VERIFIED" and not c["commit"] for c in changes):
        raise ValueError("Missing committed checkpoint evidence")
    return {"version": 1, "integration": str(root), "head": git(root, "rev-parse", "HEAD"),
            "state_sha256": digest(state_path), "queue_sha256": digest(queue_path), "changes": changes}


def apply_plan(root, directory, plan):
    root, directory = root.resolve(), directory.resolve()
    common = Path(git(root, "rev-parse", "--path-format=absolute", "--git-common-dir"))
    with exclusive(common / "token-monitor-release.lock"), exclusive(directory / "worker.lock"):
        if build_plan(root, directory) != plan:
            raise ValueError("Stale or modified plan; generate and review a fresh plan")
        state_path = directory / "state.json"
        before = state_path.read_bytes()
        state = read(state_path)
        queue = read(root / "release/queue.json")
        tasks = {t["id"]: t for t in queue["tasks"]}
        updated = copy.deepcopy(state)
        for change in plan["changes"]:
            task = tasks[change["task"]]
            item = updated["tasks"].setdefault(change["task"], {
                "attempts": [], "failures": 0, "commit": None, "commit_tree": None,
            })
            item.update(status=change["after"], reason=task.get("blocker") if change["after"] == "BLOCKED" else None,
                        evidence=task["evidence"], reviewed_checkpoint={"commit": change["commit"], "plan_head": plan["head"]})
            if change["after"] == "VERIFIED":
                item.update(commit=change["commit"], commit_tree=git(root, "rev-parse", change["commit"] + "^{tree}"))
        backup = directory / ("state.before-checkpoint-sync-" + plan["state_sha256"] + ".json")
        if backup.exists() and backup.read_bytes() != before:
            raise ValueError("Backup conflict")
        if not backup.exists():
            with backup.open("xb") as handle:
                handle.write(before)
                handle.flush()
                os.fsync(handle.fileno())
        # Pause, identity, current task, approval/quota metadata and all existing
        # attempts/retry counters are copied unchanged. This command never runs work.
        save(state_path, updated)
    return backup


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--integration", type=Path, required=True)
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--plan", type=Path, required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.apply:
        backup = apply_plan(args.integration, args.state, read(args.plan))
        print("Checkpoints adopted; pause preserved. Backup: " + str(backup))
    else:
        plan = build_plan(args.integration, args.state)
        if args.plan.exists():
            raise SystemExit("Refusing to overwrite an existing review plan")
        save(args.plan, plan)
        print(f"Review plan saved: {len(plan['changes'])} terminal checkpoint changes; state unchanged")


if __name__ == "__main__":
    main()
