TASK: Set up the pinned M0 project and real Boat CI.
BRANCH: feat/w10/tooling
WORKTREE: ~/tgu-worktrees/w10
RUN ON: tgu-run-w10 (Boat ID in dispatch, all builds/tests/browsers there, only editing and Git on pi5)
OWNS: package.json, pnpm-lock.yaml, pnpm-workspace.yaml, tsconfig*.json, Vite/Vitest/Playwright/ESLint/Prettier configs, index.html, src/main.ts (temporary bootstrap, hand over to W2 upon completion), tests/, tools/ except tools/worlds/, .github/workflows/, tasks/w10/tooling/HANDOFF.md
MUST NOT TOUCH: all other paths, especially src/core/contracts/ and other workers’ files
INTERFACES: INTERFACES.md and src/core/contracts/ — strict DOM and worker TS support, test public contracts only
CONTEXT: M0. Install inside your fork. Return only manifests and lock to pi5. No generated application build output in Git. Source textures are managed by W5. Keep the production preview server restricted to dist. Pin TypeScript 6.0.3. Use exact three + @types/three 0.187.0, @playwright/test 1.66.0 and pnpm 10.34.5 to match the image.
DEFINITION OF DONE:
  - Provide pnpm scripts dev, build, preview, typecheck, lint, format:check, test, test:e2e. Use Vite. Use COOP same-origin and COEP require-corp on dev and production preview. Bind preview on 0.0.0.0:4173. Allow Boat preview domains safely.
  - Start a minimal #space canvas, #hud, honest loading state, name and accessible fallback. W2 supplies rendering shortly. No placeholder game or art. Make empty suites unnecessary with meaningful isolation and HTTP tests and unit tests of server policy.
  - CI runs on boat only. Enforce timeouts and least privileges. Bootstrap sfw only if missing, inside the runner. Wrap every install incl. browsers. Pin actions, avoid pulling tools outside sfw. No CI credentials or third party services.
  - Lock direct dependencies, including compatible Three, Rapier compat and QA tooling. Ensure configs handle existing semicolon-free sources. Document dependency versions/licenses and any CI blocker in handoff.
  - Add meaningful tests. Pass strict typecheck, lint and relevant suites in Boat. Use sfw for package downloads.
  - Attach applicable screenshots, perf and logs under ignored artifacts/w10/tooling/ on the Pi via boat scp.
  - Write a concise task-local HANDOFF.md describing evidence, remaining work and risks.
