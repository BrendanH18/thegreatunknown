# M8 · Preserve pilot input and audio under mixed devices and interruptions

- **Branch** `feat/w9/m8-release` from `725f63f7c3dafdaba8b2f49cf81f1b0409d6786c` on feat/ops/m7-release. This is the real integrated Observatory with all three GPU outputs. The lead brings further M7 fixes into the release.
- **Worktree** W9's own T3 checkout on pi5.
- **Run on** bx_b4q2mtk9 only. Confirm the finite lease. Every build, experiment, browser, test, profiling and other compute runs there, never on the Pi or the Mac. Run `sfw` in the VM for package operations, including `sfw pnpm install --frozen-lockfile` and `sfw pnpm exec`. Stop and report any firewall failure. No package changes.
- **Owns** src/audio/flightSound*.ts, src/ui/controls.ts, src/core/{input,input-pads}*.ts, tests/m6-sound/, tests/m8-input/. Include tasks/w9/m8-release/HANDOFF.md. No edits to other worktrees, shared docs, other owners' paths or host services. Agree additional scope with the lead in advance.
- **Interfaces** Read the M8 section of INTERFACES.md on the coordination branch and the candidate plan, device protocol, art direction and contracts.

Reproduce and fix the lost WebKit tap on Enable sound while a mouse holds Thrust. Check Mute, Resume and Disable too. Use existing trusted press semantics, preserve opt-in and silence, keep held thrust until the right release, and guard against double triggers, pointer loss and synthetic activation. Check whether a very early Escape just after opening a menu can be handled safely. Coordinate if outside scope. Include real keyboard, mixed touch/mouse, tap after drag and gamepad disconnect regressions. Re-run ordinary sound, remap, compact, credits and lesson routes. Keep visuals and sound quality intact. Supply release control and compatibility notes and precise unsupported cases. No new devices, installs outside Boat or claims of native hardware.

## Done

Deliver a first usable integration revision promptly on your private branch. Provide measured, reproducible release evidence on pushed code, focused tests and regressions, strict types, scoped lint and formatting, a production build and original screenshots for visual work. Keep the first failure and its diagnostics. State where your logs and originals remain, including exact tested revisions, commands, durations, known issues and untested or unmeasurable cases. Keep the exercise proportional. No exhaustive private matrices. Never reduce the workload, invent pass values or take a software renderer as native evidence.

Keep all originals on the assigned Boat unless the lead authorizes a single serial transfer after a quiet Pi minute. No one except the lead operates a GPU, paid service or hosting. No other agents. Stop this one assigned VM with `boat stop bx_b4q2mtk9 --exact` when you finish, verify the completed snapshot and stopped state, and report the final revision, clean worktree and idle state. If the lease needs extension alert the lead early.
