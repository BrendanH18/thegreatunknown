TASK: Verify the assembly of previously approved orbital libraries
BRANCH: feat/ops/foundation
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/audio/probe.mjs (seed comparison only), reviews/LOG.md, reviews/QUEUE.md, reviews/requests/I110.md, ops/SANDBOXES.md, PROGRESS.md, DECISIONS.md, tasks/ops/foundation.md, tasks/ops/foundation/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — Only the exact approved inputs in the handoff. M0 still owns startup, host and workflow.
CONTEXT: Independent approvals exist for the libraries. No unreviewed flight entry or catalogue should ship here.
DEFINITION OF DONE:
  - Join the listed branches. Retain newer M0 records, then add outstanding decisions and review summaries. Preserve production code and fix only the offline comparison described in the handoff.
  - Run the combined gates, precision and lifecycle captures, conic reference, Sol sampling, input, journal, audio and HTTPS probes. Record any integration failure.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/ops/foundation/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
