TASK: Establish the private execution environment, delivery plan and shared simulation boundaries.
BRANCH: feat/ops/architecture
WORKTREE: ~/thegreatunknown
RUN ON: tgu-base for provisioning, tgu-review for validation, no project commands on pi5.
OWNS: AGENTS.md, CLAUDE.md, .gitignore, ops/, tasks/, reviews/, root documentation, src/core/contracts/
MUST NOT TOUCH: subsystem implementations or user credentials
INTERFACES: INTERFACES.md and src/core/contracts/
CONTEXT: M0, first commit in an empty private repository. Bootstrap before implementation.
DEFINITION OF DONE:
  - Verify the golden image by real browser readback and Git access, then verify a fork.
  - Strict typecheck the contracts using Boat's TypeScript. No application, unit runner or lint setup exists yet.
  - Capture measurements and the handoff under tasks/ops/.
  - Obtain Fable 5.2 high architecture review before M1.
