TASK: Record live HTTPS evidence and assess the entire M0 baseline
BRANCH: feat/ops/m0-evidence
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: PROGRESS.md, ops/SANDBOXES.md, reviews/LOG.md, reviews/QUEUE.md, docs/evidence/m0/, reviews/requests/M000.md, tasks/ops/m0-evidence.md, tasks/ops/m0-evidence/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — M0 page and isolated host, per F011
CONTEXT: Main at 51f91f7. No changes to code. Use a second sandbox for live browser evidence.
DEFINITION OF DONE:
  - Check the exact hosted commit, verify real response headers, proxies and worker memory.
  - Retain 3–5 images, timings, status, gaps and next steps. Do not infer native performance.
  - Check the full code and all documentation with Fable. Record CI access separately.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/ops/m0-evidence/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
