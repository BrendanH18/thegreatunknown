TASK: Freeze the next flight controls, instrumentation, diagnostics and progression transactions.
BRANCH: feat/ops/flight-boundaries
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf for verification and the assigned Fable fork for independent review
OWNS: src/core/contracts, INTERFACES.md, DECISIONS.md, PLAN.md, PROGRESS.md, ops/SANDBOXES.md, task and review records.
MUST NOT TOUCH: worker implementations, assets or dependencies
INTERFACES: INTERFACES.md, src/core/contracts/{measurement,runtime}.ts
CONTEXT: A001, A002 and the W10 toolchain. Existing renderer callers remain compatible.
DEFINITION OF DONE:
  - Make settings bindings, job dispatch and test counters usable without hidden coupling.
  - Resolve the staged scanner, jump and save decisions. Keep unapproved interfaces staged.
  - Verify strict typecheck, format, lint, Vitest and the existing browser checks in Boat.
  - Document the scope and remaining integration work in tasks/ops/flight-boundaries/HANDOFF.md.
