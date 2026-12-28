# Token Monitor release automation

The release checkout starts from GitHub `main` at `6b422f0`. The original checkout stays on `main`. This checkout contains the runner and queue. The pilot fix is on `release/task-pilot-001`. The runner keeps one coding slot and one sequential test subprocess. The host had 16 logical processors and about 4.6 GiB of free RAM during setup, so there is no second coding slot enabled.

## Queue and evidence

The current application uses Next16 and Node22.x. Future queue checks generate Next types before TypeScript and retain the existing Webpack build explicitly. The verified physical dependency installation and lock hash are recorded in external `dependency-installation.json`; do not reuse the incomplete old shared dependency tree. The service is disabled and stopped at a documented release HOLD; conditional deployment authorization is retained. Restore `systemctl --user enable --now token-monitor-release.service` after resolving blockers and deliberately clearing the checkpoint pause.

[queue.json](queue.json) holds requirements, paths, dependencies, acceptance tests and initial statuses. The [release verification snapshot](VERIFICATION.md) records completed checks and open gates. The external state directory contains `state.json`, `report.md`, per-command logs and default task worktrees. Keep that directory when restarting the host or updating the runner. The report distinguishes local fixture results from provider-backed or hosted verification.

Queue `status` is the initial execution fallback, including BLOCKED guards against duplicate external coding; it is not the current dashboard. Per-task `checkpoint_status`/`checkpoint_commit` show the timestamped reviewed snapshot. External state.json remains authoritative after subsequent attempts. Never mark fallback tasks VERIFIED merely to align dashboard counts or bypass missing evidence.

The [account and demo-portfolio production plan](ACCOUNT_DEMO_PLAN.md) defines one complete user-facing feature. Its focused tasks are under queue.json `planned_features`, with explicit PLANNED statuses and acceptance criteria. They do not execute or count as verified until promoted into the main task list with reproduction and executable checks. This planning update starts no workers.

The price specification calls for a one-time TMR transfer for 30 or 365 days of prepaid access. Standard is indexed to 7/70 USDC and Premium to 12/120 USDC. The billing suite uses isolated test orders and mocked chain responses. The route inventory confirms registered handlers. Separate fixture suites exercise session isolation, payments, and account entitlements.

Verification-only tasks run the existing tests and TypeScript. They create no product commit. Coding tasks require a reproduction, passing targeted checks, a scoped diff, and a separate read-only review before the task commit. Required predecessor commits must be present in the integration checkout for dependent coding work. Use local integration after reviewing the predecessor diff. Continue a blocked task by documenting the resolved dependency, making its verification commands executable, and running `requeue TASK-ID`. Requeue preserves earlier attempts and opens a new retry budget after the recorded blocker has been reviewed.

The runner queries `model/list` through the installed Codex CLI. It uses a saved ChatGPT login and does not pass through API keys or provider secrets. The configured models are Luna for triage, Terra for UI, Sol for implementation, and Astra for explicitly approved escalation. Unavailable exact IDs block tasks assigned to them. `approve-astra TASK-ID` records explicit approval for a task configured with the escalation role.

The 2026-12-26 refreshed CLI discovery included all four configured IDs: `gpt-6-luna`, `gpt-6.1-terra`, `gpt-6.2-sol` and `gpt-6.3-astra`. This supersedes the earlier discovery where Sol and Astra were unavailable. Discover again on each authorized run. Do not substitute models based on a stale list.

During the interactive monitor-access task, the chat agent supervisor assigned Sol to one backend worktree, Terra to UI review, and Luna to a read-only runner audit. This interactive delegation is separate from the unattended CLI runner. The systemd service stayed inactive during agent edits to prevent duplicate coding workers. External `agent-session.json` records those assignments. Agent tool responses did not expose token usage, so no token count or remaining subscription quota is inferred. Astra was not invoked. Restart unattended work only after the interactive changes and verification evidence are integrated and the task checks are executable.

## Linux supervision

Python 3.11+, Git and Node dependencies are required. The PostgreSQL fixture uses a cached `postgres:16-alpine` Docker image, a random password and a loopback-only port. It removes the exact test container when the suite finishes. After an interruption, its next run replaces only the container with the same worktree label. Its tests create and migrate private disposable databases.

Install the user service with `sh release/install-systemd.sh` after creating `~/.config/token-monitor-release/service.env`. On native Linux, use absolute Linux paths for the Python executable, the runner and state directory. Set `TOKEN_MONITOR_NODE_MODULES`, `TEST_CHROME_PATH`, and optionally `TOKEN_MONITOR_BUILD_WORKTREES` for a disk with space for clean builds.

On this machine Ubuntu runs under WSL. The user service launches the Windows worker and Codex login through WSL interop. Use a Linux-mounted path for `RELEASE_PYTHON` and Windows paths for `RELEASE_RUNNER`, `RELEASE_STATE`, `TOKEN_MONITOR_NODE_MODULES`, `TOKEN_MONITOR_BUILD_WORKTREES`, and `TEST_CHROME_PATH`. Set `RELEASE_WINDOWS_PATH` to the Windows directories containing Git, Node, Codex, PowerShell and WSL. Use forward slashes in Windows paths inside the systemd environment file. Ubuntu has user lingering enabled; the installed release service is currently disabled for the documented HOLD. Windows must start the WSL distribution before enabled systemd user services can run.

| Action | Command |
|---|---|
| Start | `systemctl --user start token-monitor-release.service` |
| Stop after the current task | `systemctl --user stop token-monitor-release.service` |
| Pause between tasks | Load the service environment and run `python3 -B ~/.local/lib/token-monitor-release/supervise.py pause` |
| Resume | Load the service environment, run `python3 -B ~/.local/lib/token-monitor-release/supervise.py resume-state`, then start the service |
| Service status | `systemctl --user status token-monitor-release.service` |
| Local notifications | `journalctl --user -u token-monitor-release.service` |

To load the installed environment from a WSL shell, run `set -a; . ~/.config/token-monitor-release/service.env; set +a`. On Windows in the integration worktree, `python -B release/runner.py status` shows persisted queue state. `pause` and `resume-state` also work there. The service gives a running task time to finish when stopping. The worker saves its current task and attempt before starting a command. It recovers interrupted attempts and verified commit checkpoints on restart.

An explicit quota reset time suspends the worker until that time. An ambiguous or missing reset time requires manual resume. Sign-in errors pause the queue. Critical scope violations require review before it can resume. The runner performs at most two automatic retries after the initial failed attempt. A safety pause can be investigated using the recorded Git status and command logs.

Run `python -B release/test_runner.py` for offline lock, crash, pilot-gate, authentication and quota tests. Run `sh release/test_systemd.sh` under Linux to verify the actual user manager restarts a fixture worker after exit 77.

## Adopt independently reviewed checkpoints

When interactive work has been verified and committed but the persisted runner
state still has older statuses, use the offline checkpoint sync explicitly.
It accepts only a clean matching integration checkout with terminal committed
queue checkpoints. It never starts workers, clears a pause or resets attempts.
Use a new external plan filename for each reconciliation:

```text
python -B release/checkpoint_sync.py --integration D:/Projects/TokenMonitor-release --state D:/Projects/TokenMonitor-release-state --plan D:/Projects/TokenMonitor-release-state/review-plan.json
```

Review every proposed status transition and its recorded verification commit.
Verification commits follow the first-parent integration history, retaining the
latest transition to VERIFIED instead of a later documentation-only commit.
Then invoke the same command with `--apply`. The plan pins HEAD, queue/state
hashes and identity; stale or modified plans are rejected. Apply takes both
existing worker locks, saves an exact content-addressed backup and preserves
the pause, retry counters, attempt history and quota/auth metadata. Subsequent
`Runner.load` preserves explicitly adopted checkpoints with empty CLI histories.
Run `python -B release/test_checkpoint_sync.py` for the offline regression suite.
Reconciliation is separate from resolving release gates and resuming the service.
