# M4 · Cockpit and flight instrumentation

- **Branch** `feat/w2/m4-release` from the assigned revision of `feat/ops/m4-release`, rooted at main 33bac4b6.
- **Worktree** W2's separate T3 checkout on pi5.
- **Run on** bx_xssgn86s with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** tools/flight/return-skiff, entry-camera, earth-feet, src/render/surfaceVehicle.ts, src/render/cockpit*, shaders/render/surfaceExhaust.ts, tools/flight/return-cockpit and tests/m4-cockpit. Include tasks/w2/m4-release/HANDOFF.md.
- **Do not touch** other workers' paths, root docs, public hosting, builds on pi5, main or other branches. Ask the lead for any new shared interface.
- **Interfaces** See INTERFACES.md, PLAN.md M4, docs/ART_DIRECTION.md and the actual product foundation at 82554ad1. The lead supplies Vite and final integration. These sources run in the game.

Ship the real cockpit gauge and exterior view throughout return, landing and climb. Reuse your working cockpit implementation. Show altitude, speed, fuel, engine, shield/heat, pressure and surface-relative motion from current pictures. Pressure must drive plumes. Preserve the visible ship and gear in chase. Provide mountCockpit(host) in tools/flight/return-cockpit/index.mjs returning {show(page, side),dispose()} for W8 to attach. If cockpit needs an extra camera action request it early. Aim for clear representative phone and desktop views. No projected text sampling studies.

## Done

Record meaningful focused tests, type and lint results, visible evidence or a performance check where relevant, exact source revision, commands and material gaps in the handoff. Push the scoped production changes promptly. Aim for a small reviewable change and a short feedback loop. The lead runs full integrated gates and obtains independent Opus 5.5 High review against main. No separate experiments, exhaustive matrices, secret-bearing logs or external services. Preserve previous work and shut down the assigned sandbox when done.
