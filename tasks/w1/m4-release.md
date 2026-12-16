# M4 · Flight lifetime and paced resources

- **Branch** `feat/w1/m4-release` from the assigned revision of `feat/ops/m4-release`, rooted at main 33bac4b6.
- **Worktree** W1's separate T3 checkout on pi5.
- **Run on** bx_5zmzfgae with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/flight/boot.ts, play.ts, view.ts, journey.ts, src/render/viewport.ts, index.ts, admission.ts, uploads/earth.ts, terminalRelease.ts, src/flight/earthStream.ts, the optional pumpHiddenEarth method in src/core/contracts/runtime.ts and related unit tests. Include tasks/w1/m4-release/HANDOFF.md.
- **Do not touch** other workers' paths, root docs, public hosting, builds on pi5, main or other branches. Ask the lead for any new shared interface.
- **Interfaces** See INTERFACES.md, PLAN.md M4, docs/ART_DIRECTION.md and the actual product foundation at 82554ad1. The lead supplies Vite and final integration. These sources run in the game.

Port the real paused Earth resource release and paced crossing from I207 6c744a44 and C3607 bc5d7c91. Retain the release build's new orbit capture, withdrawal and disposal hooks. Preserve the existing playable map, camera, pause, save/resume and departure into Earth return. Keep one owner through replacement and loss. Check pause facing away, photo, and re-entry from menu.

## Done

Record meaningful focused tests, type and lint results, visible evidence or a performance check where relevant, exact source revision, commands and material gaps in the handoff. Push the scoped production changes promptly. Aim for a small reviewable change and a short feedback loop. The lead runs full integrated gates and obtains independent Opus 5.5 High review against main. No separate experiments, exhaustive matrices, secret-bearing logs or external services. Preserve previous work and shut down the assigned sandbox when done.
