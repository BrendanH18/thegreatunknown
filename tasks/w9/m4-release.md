# M4 · Atmospheric return audio

- **Branch** `feat/w9/m4-release` from the assigned revision of `feat/ops/m4-release`, rooted at main 33bac4b6.
- **Worktree** W9's separate T3 checkout on pi5.
- **Run on** bx_b4q2mtk9 with a finite lease. Boat for all project commands. Use sfw and the frozen lock.
- **Owns** src/audio, tools/flight/return-audio and tests/m4-audio. Include tasks/w9/m4-release/HANDOFF.md.
- **Do not touch** other workers' paths, root docs, public hosting, builds on pi5, main or other branches. Ask the lead for any new shared interface.
- **Interfaces** See INTERFACES.md, PLAN.md M4, docs/ART_DIRECTION.md and the actual product foundation at 82554ad1. The lead supplies Vite and final integration. These sources run in the game.

Connect real return telemetry to the existing opt-in audio system. Preserve explicit silent mode, volume, mute and vacuum behaviour. Support pressure, engines and touchdown cues and retire on hide/end. Supply export function returnAudio(host, signal) returning {show(page),dispose()} from tools/flight/return-audio/index.mjs. W8 calls this once on mount and on successful publication. Confirm user activation path, including need for a fresh gesture, with W8. Check actual playback lifecycle with ordinary browser automation. No new sample downloads.

## Done

Record meaningful focused tests, type and lint results, visible evidence or a performance check where relevant, exact source revision, commands and material gaps in the handoff. Push the scoped production changes promptly. Aim for a small reviewable change and a short feedback loop. The lead runs full integrated gates and obtains independent Opus 5.5 High review against main. No separate experiments, exhaustive matrices, secret-bearing logs or external services. Preserve previous work and shut down the assigned sandbox when done.
