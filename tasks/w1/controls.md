TASK: Implement remappable keyboard, mouse and gamepad controls and independent settings.
BRANCH: feat/w1/controls
WORKTREE: ~/tgu-worktrees/w1
RUN ON: tgu-run-w1 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/core/ except contracts, colocated tests, tasks/w1/controls/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createInput, defaultSettings, writeSettings and readSettings in INTERFACES.md A003
CONTEXT: Respect the initial layout, input focus and typed public dispatch. Talk to W8 through the root only. Use defaultSettings without localStorage during diagnostics.
DEFINITION OF DONE:
  - Support key rebinding without collisions, mouse drag or pointer flight, gamepads with dead zones and missing-device recovery. Handle blur, release, visibility, uninterrupted text entry and pause.
  - Check validity and clamp numeric settings. Recover cleanly from storage errors and corrupt settings. Provide a concise public mapping and browser evidence from the assigned VM.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w1/controls/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
