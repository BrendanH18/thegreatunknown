# M4 · Terrain, air and surface sunset

- **Branch** `feat/w5/m4-release` from the assigned revision of `feat/ops/m4-release`, rooted at main 33bac4b6.
- **Worktree** W5's separate T3 checkout on pi5.
- **Run on** bx_6j8bdc23 with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/planet, shaders/planet, tools/worlds, src/workers/terrain.worker.ts and tests/m4-worlds. Include tasks/w5/m4-release/HANDOFF.md.
- **Do not touch** other workers' paths, root docs, public hosting, builds on pi5, main or other branches. Ask the lead for any new shared interface.
- **Interfaces** See INTERFACES.md, PLAN.md M4, docs/ART_DIRECTION.md and the actual product foundation at 82554ad1. The lead supplies Vite and final integration. These sources run in the game.

Ship terrain and atmosphere work needed by PLAN M4. Verify six biome generation, crack-free LOD, atmospheric scattering, limb, ocean glint, coasts, parallax clouds and moving storms from the actual paths. Integrate a real Earth sunset accessible from the ground, using existing C3605/C4005 optics and a player-visible daylight/time preview only if clearly labelled and tied to the real location. Give W8 and lead a simple callable interface for that view early. No separate viewer project. Prioritise visible quality, avoid single-pixel work. Preserve simulation clock, physical terrain and contact registration.

## Done

Record meaningful focused tests, type and lint results, visible evidence or a performance check where relevant, exact source revision, commands and material gaps in the handoff. Push the scoped production changes promptly. Aim for a small reviewable change and a short feedback loop. The lead runs full integrated gates and obtains independent Opus 5.5 High review against main. No separate experiments, exhaustive matrices, secret-bearing logs or external services. Preserve previous work and shut down the assigned sandbox when done.
