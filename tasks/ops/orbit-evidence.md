TASK: Check the full M1, M2 and M3 baseline and the public orbital flight
BRANCH: feat/ops/orbit-evidence
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: PLAN.md, PROGRESS.md, DECISIONS.md, INTERFACES.md, ops/SANDBOXES.md, reviews/QUEUE.md, reviews/LOG.md, reviews/requests/M103.md, docs/evidence/orbit/, tasks/ops/orbit-evidence.md, tasks/ops/orbit-evidence/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — Use I111 exactly for public HTTP comparisons. Review these records separately from the three milestone verdicts.
CONTEXT: The public preview serves b0bceae, the approved first orbital assembly
DEFINITION OF DONE:
  - Check the public build, cross-origin isolation, orbit insertion, powered input, onboard view and a 10 m/s node.
  - Preserve original PNGs and report the scope of the precision sweep and lunar proofs. Keep the CI bootstrap result and software limitations explicit.
  - Request full architecture and gameplay review for each milestone against its acceptance criteria.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/ops/orbit-evidence/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
