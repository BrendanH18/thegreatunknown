# M4 · Daylight sky and stellar continuity

- **Branch** `feat/w3/m4-release` from the assigned revision of `feat/ops/m4-release`, rooted at main 33bac4b6.
- **Worktree** W3's separate T3 checkout on pi5.
- **Run on** bx_95c74j8b with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/render/deepSky.ts, src/render/sky.ts, src/universe, shaders/sky, tools/universe/return-catalogue and tests/m4-sky. Include tasks/w3/m4-release/HANDOFF.md.
- **Do not touch** other workers' paths, root docs, public hosting, builds on pi5, main or other branches. Ask the lead for any new shared interface.
- **Interfaces** See INTERFACES.md, PLAN.md M4, docs/ART_DIRECTION.md and the actual product foundation at 82554ad1. The lead supplies Vite and final integration. These sources run in the game.

Ship C4803's useful daylight suppression against the current atmosphere in the real game. Maintain accurate directional stars through the limb, fade naturally in air, leave night and space intact. Guard actual sky worker load or cancellation and catalogue reuse where needed. Avoid extra catalogue requests and unnecessary work. Confirm a day and a night view. Lead owns whole-build asset packaging.

## Done

Record meaningful focused tests, type and lint results, visible evidence or a performance check where relevant, exact source revision, commands and material gaps in the handoff. Push the scoped production changes promptly. Aim for a small reviewable change and a short feedback loop. The lead runs full integrated gates and obtains independent Opus 5.5 High review against main. No separate experiments, exhaustive matrices, secret-bearing logs or external services. Preserve previous work and shut down the assigned sandbox when done.
