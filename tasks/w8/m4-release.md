# M4 · Return flight deck, controls and motion

- **Branch** `feat/w8/m4-release` from the assigned revision of `feat/ops/m4-release`, rooted at main 33bac4b6.
- **Worktree** W8's separate T3 checkout on pi5.
- **Run on** bx_7necnryg with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** tools/flight/earth-display, return-instruments, return-view, src/ui/compact.css and flightSpace.css, tests/m4-controls. Include tasks/w8/m4-release/HANDOFF.md.
- **Do not touch** other workers' paths, root docs, public hosting, builds on pi5, main or other branches. Ask the lead for any new shared interface.
- **Interfaces** See INTERFACES.md, PLAN.md M4, docs/ART_DIRECTION.md and the actual product foundation at 82554ad1. The lead supplies Vite and final integration. These sources run in the game.

Ship the actual responsive flight deck. Apply C3908 compact controls without old regressions, remove study/test language, raw errors and diagnostic query switches, add useful completion/restart, friendly guidance, actual keyboard/touch pause and visible real-time/fast assist. Keep 60 Hz simulation and all decisions. Remove the one-second airborne report cap, keep diagnostics bounded. W4 extends ascent. W9 supplies sound, W2 cockpit, W5 sunset. Attach their interfaces once supplied or send lead exact call sites. Keep camera and flight controls legible without blocking the ship at 1280x720 and 390x844. Ensure ordinary visible fast flight usable on software and hardware. Confirm action names to W10.

## Done

Record meaningful focused tests, type and lint results, visible evidence or a performance check where relevant, exact source revision, commands and material gaps in the handoff. Push the scoped production changes promptly. Aim for a small reviewable change and a short feedback loop. The lead runs full integrated gates and obtains independent Opus 5.5 High review against main. No separate experiments, exhaustive matrices, secret-bearing logs or external services. Preserve previous work and shut down the assigned sandbox when done.
