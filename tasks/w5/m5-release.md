# M5 · Explore a star and its planets before travelling

- **Branch** `feat/w5/m5-release` from the assigned revision of `feat/ops/m5-release`, based on M4 e61516a0.
- **Worktree** W5's existing separate T3 checkout on pi5.
- **Run on** bx_6j8bdc23 with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/ui/atlas/profile.ts, profile.css, profile*.ts and matching tests in tests/m5-profile. Include tasks/w5/m5-release/HANDOFF.md.
- **Do not touch** other workers' paths, main, other worktrees, public hosting or shared docs. Ask the lead for any additional path or interface change.
- **Interfaces** Follow INTERFACES.md M5, PLAN.md, PROGRESS.md, DECISIONS.md and docs/ART_DIRECTION.md. Keep the existing flight, catalogue, save and release contracts working.

Deliver an attractive accessible Star details view using selected verified system and stellar estimates. Show provenance, spectral class, mass, blackbody colour, temperature, luminosity, main-sequence lifetime, approximate habitable span, frost line and planet orbits when known, labelled as estimates where appropriate. Include a clear scaled graphic and readable values with units, e.g. a log orbital ruler. Make generated pairs special with a physically scaled barycentric orbital view derived from the real secondary body and combined GM. Prefer phase scrub and an opt-in moving preview, never advance mission time. Explain any scale exaggeration and primary-only estimates. Respect reduced motion and compact screens. Export profile(atlas:HTMLDialogElement):{open(sample:AtlasSample,id:string):void,close():void,dispose():void} from src/ui/atlas/profile.ts. W8 owns the button. Use sample.inspect with an AbortSignal. Handle absent facts and busy states. Verify close, returning focus, keyboard/touch and representative desktop/phone images.

## Done

Deliver a usable part of the shipped game. Include focused tests, typecheck, lint and formatting for changes, a representative capture for visual work and an honest short handoff with exact revision, commands, results and gaps. Send source early so adjacent workers can run against it. Prove the player's action, including cancellation or disposal where relevant. No spare experiments or exhaustive matrices. The lead owns integration, full gates and independent Opus 5.5 High review. Preserve earlier results, coordinate any evidence transfer with the lead, then stop the assigned sandbox exactly when done and verify the snapshot.
