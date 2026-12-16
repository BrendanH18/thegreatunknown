# M5 · Seeded Galactic light, population and dust for the flight atlas

- **Branch** `feat/w3/m5-release` from the assigned revision of `feat/ops/m5-release`, based on M4 e61516a0.
- **Worktree** W3's existing separate T3 checkout on pi5.
- **Run on** bx_95c74j8b with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/universe/galaxyChart*.ts and matching tests in tests/m5-galaxy. Include tasks/w3/m5-release/HANDOFF.md.
- **Do not touch** other workers' paths, main, other worktrees, public hosting or shared docs. Ask the lead for any additional path or interface change.
- **Interfaces** Follow INTERFACES.md M5, PLAN.md, PROGRESS.md, DECISIONS.md and docs/ART_DIRECTION.md. Keep the existing flight, catalogue, save and release contracts working.

Produce a beautiful top-down view of the actual Galaxy using density.ts and galacticLightField.ts for axes, scale, luminous bar, thin spiral arms, thick disc, bulge, faint halo and dust. Calibrate gradients to show the arms through dust, irregular bright clusters, granular starlight and a diffuse rim. Use an explicit keyed substream of createRandom(seed) for any stochastic detail. Generate locally in a lazy worker when requested. Keep accurate orientation, no stored or invented selectable stars, no network assets, bounded memory and work. In src/universe/galaxyChart.ts export galaxyChart(seed:number,signal:AbortSignal):Promise<{width:number,span:number,pixels:Uint8ClampedArray}>. The square covers span light-years (suggest 112000), centred on the Galactic centre. Pixel row 0 points up (+v), column 0 left (−u), Sol is horizontally LEFT of the centre and galactocentric X is positive towards Sol. RGBA sRGB. Communicate a first pin to W2 quickly. Check representative deterministic seeds, cancellation, finite performance and actual composite with W2.

## Done

Deliver a usable part of the shipped game. Include focused tests, typecheck, lint and formatting for changes, a representative capture for visual work and an honest short handoff with exact revision, commands, results and gaps. Send source early so adjacent workers can run against it. Prove the player's action, including cancellation or disposal where relevant. No spare experiments or exhaustive matrices. The lead owns integration, full gates and independent Opus 5.5 High review. Preserve earlier results, coordinate any evidence transfer with the lead, then stop the assigned sandbox exactly when done and verify the snapshot.
