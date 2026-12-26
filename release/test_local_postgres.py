"""Offline tests for the disposable PostgreSQL fixture."""
import subprocess
import unittest
from unittest.mock import Mock, patch

import local_postgres


class PostgresFixtureTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(local_postgres.sys, "argv", ["local_postgres.py", "test-command"]))
        self.platform = self.enterContext(patch.object(local_postgres.platform, "system", return_value="Windows"))
        self.guard = Mock()
        self.events = []
        self.enterContext(patch.object(subprocess, "CREATE_NO_WINDOW", 0x08000000, create=True))
        self.popen = self.enterContext(patch.object(subprocess, "Popen", side_effect=self.start_guard))
        self.enterContext(patch.object(subprocess, "run", side_effect=self.run_command))
        self.enterContext(patch.object(subprocess, "check_output", return_value="127.0.0.1:54321\n"))
        self.guard.communicate.side_effect = lambda **kwargs: self.events.append("release guard")
        self.launch_exit = 0
        self.test_error = None

    def start_guard(self, *args, **kwargs):
        self.events.append("start guard")
        return self.guard

    def run_command(self, argv, **kwargs):
        if argv[0] == "test-command":
            self.events.append("run test")
            self.assertIn("@127.0.0.1:54321/postgres", kwargs["env"]["TEST_DATABASE_URL"])
            if self.test_error:
                raise self.test_error
            return subprocess.CompletedProcess(argv, 7)
        docker = ["wsl.exe", "--distribution", "Ubuntu", "--", "docker"]
        if self.platform.return_value != "Windows":
            docker = ["docker"]
        self.assertEqual(argv[:len(docker)], docker)
        command = argv[len(docker)]
        self.events.append(command)
        return subprocess.CompletedProcess(argv, {"container": 1, "run": self.launch_exit}.get(command, 0))

    def test_windows_guard_covers_fixture_and_test(self):
        self.assertEqual(local_postgres.main(), 7)
        self.assertEqual(self.events, ["start guard", "container", "run", "exec", "run test", "stop", "release guard"])
        self.popen.assert_called_once_with(
            ["wsl.exe", "--distribution", "Ubuntu", "--exec", "cat"],
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        self.guard.communicate.assert_called_once_with(timeout=5)

    def test_windows_guard_releases_on_fixture_launch_error(self):
        self.launch_exit = 1
        with self.assertRaisesRegex(RuntimeError, "launch exited 1"):
            local_postgres.main()
        self.assertEqual(self.events, ["start guard", "container", "run", "release guard"])

    def test_windows_guard_releases_after_test_timeout(self):
        self.test_error = subprocess.TimeoutExpired("test-command", 480)
        with self.assertRaises(subprocess.TimeoutExpired):
            local_postgres.main()
        self.assertEqual(self.events[-3:], ["run test", "stop", "release guard"])

    def test_windows_guard_reaps_process_if_stdin_close_times_out(self):
        self.guard.communicate.side_effect = subprocess.TimeoutExpired("wsl.exe", 5)
        self.assertEqual(local_postgres.main(), 7)
        self.guard.kill.assert_called_once_with()
        self.guard.wait.assert_called_once_with(timeout=5)

    def test_non_windows_uses_direct_docker_without_guard(self):
        self.platform.return_value = "Linux"
        self.assertEqual(local_postgres.main(), 7)
        self.assertEqual(self.events, ["container", "run", "exec", "run test", "stop"])
        self.popen.assert_not_called()


if __name__ == "__main__":
    unittest.main()
