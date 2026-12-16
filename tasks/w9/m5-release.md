# M5 · Live twin suns, stellar colour and the system map

- **Branch** `feat/w9/m5-release` from the assigned revision of `feat/ops/m5-release`, based on M4 e61516a0.
- **Worktree** W9's existing separate T3 checkout on pi5.
- **Run on** bx_b4q2mtk9 with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/render/viewport.ts, sky.ts, sky*.ts, src/planet stellar disc or star material only, src/ui/system.ts, systemPlot.ts, systemGeometry.ts, system.css, src/flight/sky.ts and tests/m5-suns. Include tasks/w9/m5-release/HANDOFF.md.
- **Do not touch** other workers' paths, main, other worktrees, public hosting or shared docs. Ask the lead for any additional path or interface change.
- **Interfaces** Follow INTERFACES.md M5, PLAN.md, PROGRESS.md, DECISIONS.md and docs/ART_DIRECTION.md. Keep the existing flight, catalogue, save and release contracts working.

Make a real W6 companion render as a self-luminous star from its current W4 relative position. Preserve daylight suppression, accurate sampling near and far and budget. Use existing blackbody colour work, no planet phase on the secondary and no doubling of the primary. Wide binaries are primary-lit for world shading. Keep the approximation explicit. Verify system map fit, zoom, search, distance, selection and two orbits or primary-centric relative path with correct caption. Verify the view remains useful when a companion is hundreds of AU out and planet orbits are tight. Exercise a standard Sol control plus a generated pair with W4/W6 and inspect a representative view. Ask the lead before changing any additional paths.

## Done

Deliver a usable part of the shipped game. Include focused tests, typecheck, lint and formatting for changes, a representative capture for visual work and an honest short handoff with exact revision, commands, results and gaps. Send source early so adjacent workers can run against it. Prove the player's action, including cancellation or disposal where relevant. No spare experiments or exhaustive matrices. The lead owns integration, full gates and independent Opus 5.5 High review. Preserve earlier results, coordinate any evidence transfer with the lead, then stop the assigned sandbox exactly when done and verify the snapshot.
