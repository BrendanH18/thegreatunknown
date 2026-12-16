# M5 · Two moving gravitating stars in the flight and prediction trees

- **Branch** `feat/w4/m5-release` from the assigned revision of `feat/ops/m5-release`, based on M4 e61516a0.
- **Worktree** W4's existing separate T3 checkout on pi5.
- **Run on** bx_958myym6 with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/physics/ephemeris.ts, stepper.ts, integration.ts, binary*.ts and matching tests in tests/m5-binary-flight. Include tasks/w4/m5-release/HANDOFF.md.
- **Do not touch** other workers' paths, main, other worktrees, public hosting or shared docs. Ask the lead for any additional path or interface change.
- **Interfaces** Follow INTERFACES.md M5, PLAN.md, PROGRESS.md, DECISIONS.md and docs/ART_DIRECTION.md. Keep the existing flight, catalogue, save and release contracts working.

Wire the real W6 pair into the current single-root tree without losing parent-relative precision. The primary ID and star.position remain the galaxy address and anchor. Keep the primary as the system root with galaxy parent for existing APIs. Orbit the secondary relative to the primary with total GM, and offset the primary about the barycentre at each epoch. Preserve SI, analytic Kepler motion, staged publication, moving directions, safe parent changes, differential gravity on the ship and existing guarded rails. Give the secondary a conservative finite sphere of influence that cannot steal a stable primary disk. Reject malformed or unsupported multi-star inputs. Preserve Sol, HYG, compact controls and single-star fast paths. Check the two masses and separation at representative epochs, finite orbital error, crossing, warp and a real voyage insertion with W6. Share a first pin and keep the work scoped.

## Done

Deliver a usable part of the shipped game. Include focused tests, typecheck, lint and formatting for changes, a representative capture for visual work and an honest short handoff with exact revision, commands, results and gaps. Send source early so adjacent workers can run against it. Prove the player's action, including cancellation or disposal where relevant. No spare experiments or exhaustive matrices. The lead owns integration, full gates and independent Opus 5.5 High review. Preserve earlier results, coordinate any evidence transfer with the lead, then stop the assigned sandbox exactly when done and verify the snapshot.
