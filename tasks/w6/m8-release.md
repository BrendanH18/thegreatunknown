# M8 · Verify ten minutes of flight and control long-lived resources

- **Branch** `feat/w6/m8-release` from `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c` on feat/ops/m7-release. This is the real integrated Observatory with all three GPU outputs. The lead brings further M7 fixes into the release.
- **Worktree** W6's own T3 checkout on pi5.
- **Run on** bx_b6jd96yv only. Confirm the finite lease. Every build, experiment, browser, test, profiling and other compute runs there, never on the Pi or the Mac. Run `sfw` in the VM for package operations, including `sfw pnpm install --frozen-lockfile` and `sfw pnpm exec`. Stop and report any firewall failure. No package changes.
- **Owns** src/flight/{play,ticks,sceneBudget,photos}*.ts, src/render/{viewport,vehicle}*.ts, tests/m8-endurance/. Include tasks/w6/m8-release/HANDOFF.md. No edits to other worktrees, shared docs, other owners' paths or host services. Agree additional scope with the lead in advance.
- **Interfaces** Read the M8 section of INTERFACES.md on the coordination branch and the candidate plan, device protocol, art direction and contracts.

Run the actual ship through a ten-minute ordinary production flight on Boat and check JS heap stability over 600 one-second samples, including repeated changes of camera, survey, flight menus and the Observatory. Use per-minute minima, no forced GC or reload, inspect workers, render owners, DOM and WebGL resources and keep repeatable evidence. Keep the separate precise High pass in W1/W8. Find and correct material leaks, retained scene work or avoidable per-frame churn using direct evidence. Coordinate edits outside your scope. Explicitly label software performance and missing counters. Give the lead a practical short regression as well as the sustained run. Do not use lower quality or a smaller workload as a replacement for a failed nominal hardware pass. Provide a clean stop with no open servers.

## Done

Deliver a first usable integration revision promptly on your private branch. Provide measured, reproducible release evidence on pushed code, focused tests and regressions, strict types, scoped lint and formatting, a production build and original screenshots for visual work. Keep the first failure and its diagnostics. State where your logs and originals remain, including exact tested revisions, commands, durations, known issues and untested or unmeasurable cases. Keep the exercise proportional. No exhaustive private matrices. Never reduce the workload, invent pass values or take a software renderer as native evidence.

Keep all originals on the assigned Boat unless the lead authorizes a single serial transfer after a quiet Pi minute. No one except the lead operates a GPU, paid service or hosting. No other agents. Stop this one assigned VM with `boat stop bx_b6jd96yv --exact` when you finish, verify the completed snapshot and stopped state, and report the final revision, clean worktree and idle state. If the lease needs extension alert the lead early.
