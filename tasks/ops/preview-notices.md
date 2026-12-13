TASK: Include distributable runtime notices, document the public shell and review evidence.
BRANCH: feat/ops/preview-notices
WORKTREE: ~/thegreatunknown
RUN ON: tgu-perf and the assigned independent review fork
OWNS: index.html, public/licenses/, public/horizon.svg, vite.config.ts, tests/e2e/http.spec.ts, tests/e2e/notices.spec.ts, notices, tasks, reviews, progress and ops logs
MUST NOT TOUCH: implementation paths, credential material
INTERFACES: public build output, canvas #space and status #status
CONTEXT: F010 and F002. Keep runtime notices available directly alongside the game.
DEFINITION OF DONE:
  - Verify exact bytes of license copies against exact installed dependencies on Boat.
  - Confirm file inclusion and browser behavior on both graphics backends.
  - Record evidence and decisions and provide task-local HANDOFF.md.
