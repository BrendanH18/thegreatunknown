TASK: Deliver an abortable, bounded worker pool with accessible transfer semantics.
BRANCH: feat/w1/jobs
WORKTREE: ~/tgu-worktrees/w1
RUN ON: tgu-run-w1 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: src/core/ except contracts, adjacent tests, tasks/w1/jobs/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — createJobs, serveJobs, WorkerFactory, JobHandler and JobPool
CONTEXT: Use A003 messages and SAB layout. Handle absence of SAB and disposal safely. W3 and W5 supply pure handlers.
DEFINITION OF DONE:
  - Prove deterministic result transfer, copy-on-submit, single-writer shared slots, worker error recovery and cancellation of queued and running jobs. Bound queue pressure and avoid slot reuse while a writer runs.
  - Real browser worker round-trip, including shared and transfer-only runs with COOP/COEP and CSP. Check browser errors.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w1/jobs/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
