# M4 · Production journey and acceptance checks

- **Branch** `feat/w10/m4-release` from the assigned revision of `feat/ops/m4-release`, rooted at main 33bac4b6.
- **Worktree** W10's separate T3 checkout on pi5.
- **Run on** bx_b9demucm with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** tests/m4-flight, tests/e2e/m4-flight.spec.ts and tasks/w10/m4-release. Include tasks/w10/m4-release/HANDOFF.md.
- **Do not touch** other workers' paths, root docs, public hosting, builds on pi5, main or other branches. Ask the lead for any new shared interface.
- **Interfaces** See INTERFACES.md, PLAN.md M4, docs/ART_DIRECTION.md and the actual product foundation at 82554ad1. The lead supplies Vite and final integration. These sources run in the game.

Provide a repeatable production walkthrough using actual visible user inputs on the integrated M4 build. Cover ordinary entry from the menu or flight, approach, Land, stable support, explicit Depart and powered ascent with continuity, one honest cancellation and useful restart. Keep short essential smoke in core E2E if practical and a bounded real flight runner in tests/m4-flight against dist or the hosted URL. Save representative native screenshots and frame timings. Coordinate with W7 and W8. Start by tracing the real path, run against my build as soon as available. Do not author a substitute scene or another private pilot. Preserve ordinary test gate speed.

## Done

Record meaningful focused tests, type and lint results, visible evidence or a performance check where relevant, exact source revision, commands and material gaps in the handoff. Push the scoped production changes promptly. Aim for a small reviewable change and a short feedback loop. The lead runs full integrated gates and obtains independent Opus 5.5 High review against main. No separate experiments, exhaustive matrices, secret-bearing logs or external services. Preserve previous work and shut down the assigned sandbox when done.
