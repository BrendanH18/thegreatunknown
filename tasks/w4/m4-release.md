# M4 · Guided ascent and atmospheric flight

- **Branch** `feat/w4/m4-release` from the assigned revision of `feat/ops/m4-release`, rooted at main 33bac4b6.
- **Worktree** W4's separate T3 checkout on pi5.
- **Run on** bx_htbb8d4j with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/physics, tools/flight/return-guidance, earth-waypoints, earth-pilot/mission.ts, pilot-release/mission.ts and picture.ts, air-link, tools/physics/air-resume/index.ts and tests/m4-ascent. Include tasks/w4/m4-release/HANDOFF.md.
- **Do not touch** other workers' paths, root docs, public hosting, builds on pi5, main or other branches. Ask the lead for any new shared interface.
- **Interfaces** See INTERFACES.md, PLAN.md M4, docs/ART_DIRECTION.md and the actual product foundation at 82554ad1. The lead supplies Vite and final integration. These sources run in the game.

Carry the same owner after Depart to a usable controlled climb and stable hover at about 20 m after the 5 m handoff. Use the existing proven C4006 and C4202 logic. Replace the one-second experiment and make the end useful. Preserve deliberate ascent, honest coast, pause, time, heat, fuel and control costs. Work with W6 at the 5 m exit. W6 owns admit.ts and paid(). W8 is removing the 60-frame reporting cap. Communicate action names, pace and endpoint early. Include a real short engine/drag/heating check and a takeoff-to-hover test. No changes to contact tuning.

## Done

Record meaningful focused tests, type and lint results, visible evidence or a performance check where relevant, exact source revision, commands and material gaps in the handoff. Push the scoped production changes promptly. Aim for a small reviewable change and a short feedback loop. The lead runs full integrated gates and obtains independent Opus 5.5 High review against main. No separate experiments, exhaustive matrices, secret-bearing logs or external services. Preserve previous work and shut down the assigned sandbox when done.
