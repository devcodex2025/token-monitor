"""Offline checkpoint adoption regression tests; no account or provider calls."""
import copy
import json
from pathlib import Path
import tempfile
import unittest

from checkpoint_sync import apply_plan, build_plan, digest, git
from runner import Runner, read, save


class CheckpointTests(unittest.TestCase):
    def setUp(self):
        sandbox = tempfile.TemporaryDirectory()
        self.addCleanup(sandbox.cleanup)
        self.root = Path(sandbox.name) / "repo"
        self.directory = Path(sandbox.name) / "state"
        (self.root / "release").mkdir(parents=True)
        self.directory.mkdir()
        self.queue = {"pilot": "PILOT-001", "tasks": [{
            "id": "PILOT-001", "status": "READY", "checkpoint_status": "VERIFIED",
            "priority": 2, "title": "Fixture", "dependencies": [], "files": [],
            "evidence": ["Fixture checks exit0"],
        }]}
        save(self.root / "release/queue.json", self.queue)
        git(self.root, "init", "-q")
        git(self.root, "add", ".")
        git(self.root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Verified fixture")
        self.state = {"version": 1, "integration": str(self.root.resolve()),
                      "pause": {"kind": "quota", "until": None, "reason": "Manual resume required"},
                      "current": None, "astra_approved": [], "tasks": {}}
        save(self.directory / "state.json", self.state)

    def test_plan_is_read_only_and_load_preserves_adoption(self):
        before = digest(self.directory / "state.json")
        plan = build_plan(self.root, self.directory)
        self.assertEqual(digest(self.directory / "state.json"), before)
        backup = apply_plan(self.root, self.directory, plan)
        self.assertEqual(digest(backup), before)
        runner = Runner(self.root, self.directory)
        runner.load()
        self.assertEqual(runner.state["tasks"]["PILOT-001"]["status"], "VERIFIED")
        self.assertEqual(runner.state["pause"], self.state["pause"])

    def test_existing_attempts_and_counters_preserved(self):
        self.state["tasks"]["PILOT-001"] = {"status": "BLOCKED", "failures": 3, "attempts": [{"result": "BLOCKED"}]}
        save(self.directory / "state.json", self.state)
        plan = build_plan(self.root, self.directory)
        apply_plan(self.root, self.directory, plan)
        item = read(self.directory / "state.json")["tasks"]["PILOT-001"]
        self.assertEqual(item["failures"], 3)
        self.assertEqual(item["attempts"], [{"result": "BLOCKED"}])

    def test_modified_or_stale_plan_cannot_write(self):
        plan = build_plan(self.root, self.directory)
        forged = copy.deepcopy(plan)
        forged["changes"][0]["after"] = "READY"
        before = digest(self.directory / "state.json")
        with self.assertRaises(ValueError):
            apply_plan(self.root, self.directory, forged)
        self.assertEqual(digest(self.directory / "state.json"), before)
        self.state["pause"]["reason"] = "New quota state"
        save(self.directory / "state.json", self.state)
        with self.assertRaises(ValueError):
            apply_plan(self.root, self.directory, plan)

    def test_wrong_identity_active_or_dirty_checkout_rejected(self):
        for field, value in [("integration", str(self.root.parent)), ("current", "PILOT-001")]:
            state = {**self.state, field: value}
            save(self.directory / "state.json", state)
            with self.assertRaises(ValueError):
                build_plan(self.root, self.directory)
        save(self.directory / "state.json", self.state)
        (self.root / "unreviewed.txt").write_text("dirty")
        with self.assertRaises(ValueError):
            build_plan(self.root, self.directory)

    def test_nonterminal_queue_cannot_be_imported(self):
        self.queue["tasks"][0]["checkpoint_status"] = "READY"
        save(self.root / "release/queue.json", self.queue)
        git(self.root, "add", ".")
        git(self.root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Unfinished fixture")
        with self.assertRaisesRegex(ValueError, "nonterminal"):
            build_plan(self.root, self.directory)

    def test_blocked_checkpoint_does_not_clear_pause(self):
        self.queue["tasks"][0].update(status="BLOCKED", checkpoint_status="BLOCKED", blocker="External dependency")
        save(self.root / "release/queue.json", self.queue)
        git(self.root, "add", ".")
        git(self.root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Blocked fixture")
        plan = build_plan(self.root, self.directory)
        apply_plan(self.root, self.directory, plan)
        after = read(self.directory / "state.json")
        self.assertEqual(after["pause"], self.state["pause"])
        self.assertEqual(after["tasks"]["PILOT-001"]["status"], "BLOCKED")

    def test_docs_commit_does_not_replace_verification_commit(self):
        verified = git(self.root, "rev-parse", "HEAD")
        (self.root / "notes.md").write_text("Documentation only")
        git(self.root, "add", ".")
        git(self.root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Notes")
        self.queue["tasks"][0]["evidence"].append("Additional documentation of the same verification")
        save(self.root / "release/queue.json", self.queue)
        git(self.root, "add", ".")
        git(self.root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Queue evidence notes")
        self.assertNotEqual(git(self.root, "rev-parse", "HEAD"), verified)
        self.assertEqual(build_plan(self.root, self.directory)["changes"][0]["commit"], verified)

    def test_reverification_uses_latest_transition(self):
        self.queue["tasks"][0]["checkpoint_status"] = "BLOCKED"
        save(self.root / "release/queue.json", self.queue)
        git(self.root, "add", ".")
        git(self.root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Blocked")
        self.queue["tasks"][0]["checkpoint_status"] = "VERIFIED"
        save(self.root / "release/queue.json", self.queue)
        git(self.root, "add", ".")
        git(self.root, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Reverified")
        verified = git(self.root, "rev-parse", "HEAD")
        self.assertEqual(build_plan(self.root, self.directory)["changes"][0]["commit"], verified)


if __name__ == "__main__":
    unittest.main(verbosity=2)
