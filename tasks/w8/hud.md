TASK: Design and implement a polished flight HUD with touch and keyboard interaction.
BRANCH: feat/w8/hud
WORKTREE: ~/tgu-worktrees/w8
RUN ON: tgu-run-w8 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/ui/, public/fonts/, colocated tests, tasks/w8/hud/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createHud(root, dispatch): Hud, Session and Action
CONTEXT: Await detailed interface approval before dependent implementation. M3 opening view. Use the live orbit as the hero. Aim for a finely typeset orbital flight deck. Design purpose-made thin SVG line icons, white readouts, amber active state, restrained glass only behind crucial data. No template cards or giant blocks. Hints teach by playing. See tasks/ART.md. No competing input pipeline.
DEFINITION OF DONE:
  - Overlay a readable wordmark, status and time warp, concise objective, targeting reticle and selected target, physical flight telemetry and affordances for maps, scan, view, pause and settings. Provide accessible labels, touch and narrow view. Only present working actions or clearly unavailable states.
  - Vanilla DOM with reused nodes and sampled formatting, no layout thrash. Maintain unobstructed middle composition. Color-safe state, reduced motion, focused keyboard interactions. Provide actual keyboard shortcuts to lead.
  - Build an isolated typed fixture in Boat and iterate. Capture 16:9, laptop, portrait phone, landscape phone and touch tablet with contrast and bounds checks. Describe follow-up map and dialog interface needs.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w8/hud/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
