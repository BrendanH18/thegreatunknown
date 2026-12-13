TASK: Create responsive, spatially believable cockpit sound and an adaptive ambient score.
BRANCH: feat/w9/mix
WORKTREE: ~/tgu-worktrees/w9
RUN ON: tgu-run-w9 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/audio/, colocated tests, tasks/w9/mix/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createAudio(random): CockpitAudio, user gesture unlock, Session, cue
CONTEXT: Await detailed interface approval before dependent implementation. M7. See tasks/ART.md. Chase and photo views are external. Original browser-synthesized Web Audio. Keep space silent outside, transmit vibrations via hull and cockpit, atmosphere noise proportional to air movement. Sound should reward exploration and leave space.
DEFINITION OF DONE:
  - Low noise floor, envelope-shaped propulsion and RCS, dynamic pressure, ambient harmony with flight state and tasteful UI earcons. Reproducible score via supplied generator. Smooth fades, mute and pause.
  - Test unlock, teardown, gain constraints, repeat calls and silent external vacuum. Browser-prove output using OfflineAudioContext or recordings, include peak and spectrum evidence and browser errors. No autoplay bypass.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w9/mix/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
