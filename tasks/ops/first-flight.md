TASK: Assemble a playable flight candidate from independently approved inputs
BRANCH: feat/ops/first-flight
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: README.md, AGENTS.md and ops/RUNPOD.md from A023, tasks/ops/first-flight/{sources.tsv,verify.py}, approved files listed in the integration handoff, release records, PROGRESS.md, DECISIONS.md, INTERFACES.md, PLAN.md, ops/SANDBOXES.md, reviews/ and tasks/ for the included inputs, tasks/ops/first-flight.md, tasks/ops/first-flight/HANDOFF.md
MUST NOT TOUCH: all other paths, including unlisted research. Preserve approved shared contract bytes
INTERFACES: INTERFACES.md and src/core/contracts/ — Only existing approved interfaces. Record any integration changes as a separate, explicit delta. No prototype becomes public without review.
CONTEXT: The foundation on main is reviewed. Retain its ancestry. Do not bring staging-only commits into the release history.
DEFINITION OF DONE:
  - Check source provenance against approved revisions including revised files, contracts, host and CI. Keep unreviewed experiments out of this tree, including the candidate contact runtime.
  - Run full gates, loopback HTTPS with production distribution, controlled graphics and orbit sweeps, guided UI flight, local export and discovery. No publication before Fable approval. Record remaining performance, native and gameplay omissions.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/ops/first-flight/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
