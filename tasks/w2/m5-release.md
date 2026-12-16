# M5 · An accurate face-on Galaxy view at playable zoom levels

- **Branch** `feat/w2/m5-release` from the assigned revision of `feat/ops/m5-release`, based on M4 e61516a0.
- **Worktree** W2's existing separate T3 checkout on pi5.
- **Run on** bx_xssgn86s with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/ui/atlas/plot.ts, geometry.ts, galaxy.ts and matching tests in tests/m5-chart. Include tasks/w2/m5-release/HANDOFF.md.
- **Do not touch** other workers' paths, main, other worktrees, public hosting or shared docs. Ask the lead for any additional path or interface change.
- **Interfaces** Follow INTERFACES.md M5, PLAN.md, PROGRESS.md, DECISIONS.md and docs/ART_DIRECTION.md. Keep the existing flight, catalogue, save and release contracts working.

Composite W3's new galaxy onto the real pan and zoom view behind points and rings. Use the same light-year projection as marker and centre, clipped, with clear north, stellar anchors, subtle scale, legible Sol, here, selected and region destinations without overprinting. Aim for striking natural detail on a dark adapted screen. Transition smoothly when zooming, and keep local views uncluttered. No sprite can become a false target. W8 calls plot(canvas,view,schedule) and chart.draw(points,here,selected,survey,seed), chart.dispose(). Keep the last two new args optional. Call schedule once when ready. Cancel or discard stale work and release memory. Include useful bounded stats. Check desktop and portrait in the actual canvas and send small originals to the lead for review.

## Done

Deliver a usable part of the shipped game. Include focused tests, typecheck, lint and formatting for changes, a representative capture for visual work and an honest short handoff with exact revision, commands, results and gaps. Send source early so adjacent workers can run against it. Prove the player's action, including cancellation or disposal where relevant. No spare experiments or exhaustive matrices. The lead owns integration, full gates and independent Opus 5.5 High review. Preserve earlier results, coordinate any evidence transfer with the lead, then stop the assigned sandbox exactly when done and verify the snapshot.
