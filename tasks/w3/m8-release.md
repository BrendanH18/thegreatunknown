# M8 · Improve actual first-orbit startup and the live star field

- **Branch** `feat/w3/m8-release` from `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c` on feat/ops/m7-release. This is the real integrated Observatory with all three GPU outputs. The lead brings further M7 fixes into the release.
- **Worktree** W3's own T3 checkout on pi5.
- **Run on** bx_95c74j8b only. Confirm the finite lease. Every build, experiment, browser, test, profiling and other compute runs there, never on the Pi or the Mac. Run `sfw` in the VM for package operations, including `sfw pnpm install --frozen-lockfile` and `sfw pnpm exec`. Stop and report any firewall failure. No package changes.
- **Owns** src/flight/sky*.ts, src/universe/{firstSky,skyBatch,skyBoundary,skyDepth,galacticLightField,catalogue,voyage}*.ts, tests/m8-sky/. Include tasks/w3/m8-release/HANDOFF.md. No edits to other worktrees, shared docs, other owners' paths or host services. Agree additional scope with the lead in advance.
- **Interfaces** Read the M8 section of INTERFACES.md on the coordination branch and the candidate plan, device protocol, art direction and contracts.

Measure a true cold production flight from navigation to flight-ready with all real stars and a functioning HUD. Find the largest avoidable delay in catalogue and sky preparation and address it without changing seeded results, star counts, parallax, sky colour, arrival or the minimum opening quality. Keep main-thread work short. Share startup evidence and precise optimisations with W1/W10. If the timing bottleneck is elsewhere, fix an evidenced startup or worker issue inside this scope and coordinate any additional path. Re-run the generation and voyage invariants, representative desktop and touch starts, cancellation, worker cleanup and a known travel path. No arbitrary timers, empty placeholder skies or moved marks. No private benchmark-only work.

## Done

Deliver a first usable integration revision promptly on your private branch. Provide measured, reproducible release evidence on pushed code, focused tests and regressions, strict types, scoped lint and formatting, a production build and original screenshots for visual work. Keep the first failure and its diagnostics. State where your logs and originals remain, including exact tested revisions, commands, durations, known issues and untested or unmeasurable cases. Keep the exercise proportional. No exhaustive private matrices. Never reduce the workload, invent pass values or take a software renderer as native evidence.

Keep all originals on the assigned Boat unless the lead authorizes a single serial transfer after a quiet Pi minute. No one except the lead operates a GPU, paid service or hosting. No other agents. Stop this one assigned VM with `boat stop bx_95c74j8b --exact` when you finish, verify the completed snapshot and stopped state, and report the final revision, clean worktree and idle state. If the lease needs extension alert the lead early.
