# M5 · A predictable paid interstellar journey

- **Branch** `feat/w7/m5-release` from the assigned revision of `feat/ops/m5-release`, based on M4 e61516a0.
- **Worktree** W7's existing separate T3 checkout on pi5.
- **Run on** bx_9z8rkn32 with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/flight/journey.ts, journeyOrbit.ts, journeyPanels.ts, journeyRecord.ts, src/game/jump.ts and targeted tests in tests/m5-travel. Include tasks/w7/m5-release/HANDOFF.md.
- **Do not touch** other workers' paths, main, other worktrees, public hosting or shared docs. Ask the lead for any additional path or interface change.
- **Interfaces** Follow INTERFACES.md M5, PLAN.md, PROGRESS.md, DECISIONS.md and docs/ART_DIRECTION.md. Keep the existing flight, catalogue, save and release contracts working.

Keep the existing transactional jump and campaign rules, making the arrival and status clear in play. Verify that a command uses exactly the selected star, current level, fuel, cooldown and epoch, refuses stale confirmation, retains the old ship on cancelled preparation, and survives save/load in a newly generated system. Preserve an unambiguous safe primary insertion. Never select a companion as the arrival world. Make sure HYG and Sol still work. Improve the in-game arrival message with clear destination identity and useful remaining drive information in the existing notice area. Avoid duplicate status, free refills and a new persistence format. Exercise an actual W6/W4 binary when available and a cooldown/reload or retry. Communicate any needed contract change immediately.

## Done

Deliver a usable part of the shipped game. Include focused tests, typecheck, lint and formatting for changes, a representative capture for visual work and an honest short handoff with exact revision, commands, results and gaps. Send source early so adjacent workers can run against it. Prove the player's action, including cancellation or disposal where relevant. No spare experiments or exhaustive matrices. The lead owns integration, full gates and independent Opus 5.5 High review. Preserve earlier results, coordinate any evidence transfer with the lead, then stop the assigned sandbox exactly when done and verify the snapshot.
