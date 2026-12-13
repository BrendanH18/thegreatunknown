TASK: Record the accepted M0 integration, queue and observational dataset task.
BRANCH: feat/ops/galaxy-cards
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: ops/SANDBOXES.md, reviews/, tasks/w3/catalogue.md, tasks/ops/galaxy-cards.md, DECISIONS.md and PROGRESS.md, tasks/ops/galaxy-cards/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — No code or contract changes
CONTEXT: Coordinator-only task. Existing observational product and the public software notices remain separately credited.
DEFINITION OF DONE:
  - Keep staged branch and main evidence distinct. Check paths and referenced tasks.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/ops/galaxy-cards/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
