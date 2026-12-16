# M5 · The M5 player journey and reproducible star fields

- **Branch** `feat/w10/m5-release` from the assigned revision of `feat/ops/m5-release`, based on M4 e61516a0.
- **Worktree** W10's existing separate T3 checkout on pi5.
- **Run on** bx_b9demucm with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** tests/m5-flight, tests/e2e/m5-galaxy.spec.ts, tests/m5-canonical and optional focused changes to tools/universe/*.probe.mjs. Include tasks/w10/m5-release/HANDOFF.md.
- **Do not touch** other workers' paths, main, other worktrees, public hosting or shared docs. Ask the lead for any additional path or interface change.
- **Interfaces** Follow INTERFACES.md M5, PLAN.md, PROGRESS.md, DECISIONS.md and docs/ART_DIRECTION.md. Keep the existing flight, catalogue, save and release contracts working.

Play the production build using ordinary controls. Add a fast core regression in the established e2e suite and a standalone Playwright release journey. Verify zoom, search, star details, exact catalogue identity, costs, cancel versus committed jump from Sandbox, cooldown, destination sky and searchable system, persistence and return. Cover a real pair from Browse stars → Binary stars when available, plus actual Galaxy at desktop and phone. Use time warp or wait for real cooldown. No test-only flight hooks. Exercise existing cells, neighbourhood and formation probes with a small deterministic set of signed cells read in different orders across Chromium/WebKit/Firefox (if installed). Check meaningful physical and canonical values. Keep failure messages useful. Publish tests early, then use the first combined pin to fly and request targeted evidence. The lead runs complete gates and the host.

## Done

Deliver a usable part of the shipped game. Include focused tests, typecheck, lint and formatting for changes, a representative capture for visual work and an honest short handoff with exact revision, commands, results and gaps. Send source early so adjacent workers can run against it. Prove the player's action, including cancellation or disposal where relevant. No spare experiments or exhaustive matrices. The lead owns integration, full gates and independent Opus 5.5 High review. Preserve earlier results, coordinate any evidence transfer with the lead, then stop the assigned sandbox exactly when done and verify the snapshot.
