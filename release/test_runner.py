"""Offline restart, lock, pilot gate, and quota regression tests."""
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

from codex_cli import classify
from runner import Runner, exclusive, read

RELEASE = Path(__file__).resolve().parent


def task(name):
    return {
        "id": name, "priority": 0, "status": "READY", "title": name,
        "dependencies": [], "files": [], "evidence": [],
        "checks": [{"argv": ["$python", "-c", "print('fixture checks passed')"]}],
    }


class RunnerTests(unittest.TestCase):
    def setUp(self):
        sandbox = tempfile.TemporaryDirectory()
        self.addCleanup(sandbox.cleanup)
        self.root = Path(sandbox.name) / "repo"
        release = self.root / "release"
        release.mkdir(parents=True)
        (release / "queue.json").write_text(json.dumps({
            "pilot": "PILOT-001", "tasks": [task("PILOT-001"), task("NEXT-001")],
        }))
        self.state = Path(sandbox.name) / "state"
        for args in (["init", "-q"], ["add", "."],
                     ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                      "commit", "-qm", "Fixture"]):
            subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)
        self.runner = Runner(self.root, self.state)
        self.runner.load()

    def child(self, code):
        script = ("import sys,os\nfrom pathlib import Path\nsys.path.insert(0,sys.argv[1])\n"
                  "from runner import Runner,exclusive\n"
                  "r=Runner(Path(sys.argv[2]),Path(sys.argv[3])); r.load()\n" + code)
        return subprocess.run([sys.executable, "-B", "-c", script, str(RELEASE),
                               str(self.root), str(self.state)], capture_output=True, timeout=30)

    def test_abrupt_exit_recovers_and_holds_main_queue_until_pilot(self):
        child = self.child(
            "with exclusive(r.directory/'worker.lock'):\n"
            " r.command=lambda *_:os._exit(77)\n"
            " r.run(pilot_only=False)\n"
        )
        self.assertEqual(child.returncode, 77, child.stderr)
        persisted = read(self.state / "state.json")
        self.assertEqual(persisted["current"], "PILOT-001")
        self.assertEqual(persisted["tasks"]["NEXT-001"]["status"], "READY")
        resumed = self.child("with exclusive(r.directory/'worker.lock'):\n r.run(pilot_only=False)\n")
        self.assertEqual(resumed.returncode, 0, resumed.stderr)
        persisted = read(self.state / "state.json")
        self.assertIsNone(persisted["current"])
        self.assertEqual(persisted["tasks"]["PILOT-001"]["attempts"][0]["result"], "INTERRUPTED")
        self.assertEqual(persisted["tasks"]["PILOT-001"]["status"], "VERIFIED")
        self.assertEqual(persisted["tasks"]["NEXT-001"]["status"], "VERIFIED")

    def test_lock_rejects_a_second_process(self):
        with exclusive(self.state / "worker.lock"):
            child = self.child("with exclusive(r.directory/'worker.lock'):\n print('unexpected')\n")
        self.assertNotEqual(child.returncode, 0)
        self.assertIn(b"Another release worker", child.stderr)

    def test_quota_without_reset_does_not_issue_another_attempt(self):
        _, pause = classify('{"type":"turn.failed","error":{"message":"usage limit reached"}}', "")
        self.assertIsNone(pause["until"])
        self.runner.state["pause"] = pause | {"reason": "Simulated quota error"}
        self.runner.persist()
        restarted = Runner(self.root, self.state)
        restarted.load()
        with patch.object(restarted, "attempt", side_effect=AssertionError("unexpected cloud attempt")):
            restarted.run(pilot_only=False)
        self.assertEqual(read(self.state / "state.json")["pause"]["kind"], "quota")

    def test_quota_waits_until_structured_reset_time(self):
        reset = (datetime.now(timezone.utc) + timedelta(seconds=0.4)).isoformat()
        event = {"type": "error", "message": "usage_limit_reached", "resets_at": reset}
        _, pause = classify(json.dumps(event), "")
        self.assertEqual(pause["until"], reset)
        self.runner.state["pause"] = pause | {"reason": "Simulated timed quota error"}
        self.runner.persist()

        def check_after_reset(_task):
            self.assertGreaterEqual(datetime.now(timezone.utc), datetime.fromisoformat(reset))
            self.runner.state["tasks"]["PILOT-001"].update(status="VERIFIED")

        with patch.object(self.runner, "attempt", side_effect=check_after_reset) as attempt:
            self.runner.run(pilot_only=True)
        attempt.assert_called_once()
        self.assertIsNone(read(self.state / "state.json")["pause"])

    def test_auth_error_stops_cloud_calls(self):
        _, pause = classify("", "401 Unauthorized while refreshing token")
        self.assertEqual(pause, {"kind": "authentication"})

    @unittest.skipUnless(os.name == "nt", "Windows process containment")
    def test_windows_crash_stops_descendants(self):
        fixture = (
            "from pathlib import Path\nimport sys,time\n"
            "state=Path(sys.argv[1]); (state/'child-ready').touch()\n"
            "for _ in range(100):\n"
            " if (state/'probe').exists():\n"
            "  (state/'orphan').touch(); break\n"
            " time.sleep(.025)\n"
        )
        crashed = self.child(
            "from windows_job import contain_worker\nimport subprocess,time\n"
            "contain_worker()\n"
            f"subprocess.Popen([sys.executable,'-c',{fixture!r},sys.argv[3]],"
            "stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)\n"
            "for _ in range(100):\n"
            " if (r.directory/'child-ready').exists(): os._exit(77)\n"
            " time.sleep(.025)\n"
            "raise RuntimeError('fixture did not launch')\n"
        )
        self.assertEqual(crashed.returncode, 77, crashed.stderr)
        (self.state / "probe").touch()
        time.sleep(0.3)
        self.assertFalse((self.state / "orphan").exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
