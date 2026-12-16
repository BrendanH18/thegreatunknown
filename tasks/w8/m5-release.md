# M5 · Galaxy navigation, useful samples and accessible star details

- **Branch** `feat/w8/m5-release` from the assigned revision of `feat/ops/m5-release`, based on M4 e61516a0.
- **Worktree** W8's existing separate T3 checkout on pi5.
- **Run on** bx_7necnryg with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/ui/atlas.ts, atlas.css, atlas/browse.ts, atlas/query.ts, other atlas CSS except profile, and related tests in tests/m5-navigation. Include tasks/w8/m5-release/HANDOFF.md.
- **Do not touch** other workers' paths, main, other worktrees, public hosting or shared docs. Ask the lead for any additional path or interface change.
- **Interfaces** Follow INTERFACES.md M5, PLAN.md, PROGRESS.md, DECISIONS.md and docs/ART_DIRECTION.md. Keep the existing flight, catalogue, save and release contracts working.

Connect W1/W2/W5 in the player atlas. Keep the current keyboard, pointer, touch, zoom, search, confirmation and exact-ID paths. Provide an inviting Galaxy preset showing the luminous map, one-action access to real Regions targets, and Browse stars → Binary stars (kind binaries). Ensure a selected pair can be found and identified without copying an address. Add a clearly discoverable Star details action for selected including home and observation-only, enabled with sample.inspect. Use W5 profile(dialog).open(sample,id), close and dispose on changes. W2 plot(canvas,view,schedule), chart.draw(points,here,selected,!!picker,sample?.seed) and chart.dispose(). Preserve the meaning of existing presets and route tests. Never choose travel implicitly. Verify representative desktop, phone, landscape and keyboard flows. Aim for calm, readable hand-set typography and a large, unobstructed map.

## Done

Deliver a usable part of the shipped game. Include focused tests, typecheck, lint and formatting for changes, a representative capture for visual work and an honest short handoff with exact revision, commands, results and gaps. Send source early so adjacent workers can run against it. Prove the player's action, including cancellation or disposal where relevant. No spare experiments or exhaustive matrices. The lead owns integration, full gates and independent Opus 5.5 High review. Preserve earlier results, coordinate any evidence transfer with the lead, then stop the assigned sandbox exactly when done and verify the snapshot.
