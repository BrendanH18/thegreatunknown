TASK: Build an actionable scan, discovery, mission and persistence loop.
BRANCH: feat/w7/survey
WORKTREE: ~/tgu-worktrees/w7
RUN ON: tgu-run-w7 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/game/, colocated tests, tasks/w7/survey/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createProgression(mode, seed, saved?), Journal, Progression, createSaveStore, Save, Flight, Action
CONTEXT: Await detailed A003 approval. M6. Implement the A003 progression boundary. Use real body data. First action Scan Earth. Sol guided campaign, unknown mode and sandbox privileges. Return user-facing feedback and progress, no DOM. IndexedDB saves. No silent resource or jump shortcuts.
DEFINITION OF DONE:
  - Allow range-checked scanning over time with visible progress and cancellation on a second scan or range loss. First-discovery tags, traveled IDs, unique renaming, objective updates, finite rewards, collection and purchasable upgrades. Validate jump cooldown, fuel and scanner status, signal acceptance to the root. Never mutate the borrowed ship.
  - Versioned save/load with deep validation, immutable snapshots, recovery from unavailable storage, duplicate reward and corrupted-state tests. Exercise scanner and jump upgrades. The lead wires accepted transactions, engine and shield levels and Sandbox effects after interface approval.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w7/survey/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
