# Contributing to The Great Unknown

Thanks for your interest in contributing to **The Great Unknown**!

## Local Setup

Requirements:

- **Node.js 24** (`>=24 <25`)
- **pnpm 10** (`pnpm@10.34.5`, or enable via `corepack enable`)

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Socket checks dependency changes on GitHub through Project Report and Pull Request Alerts.

## Checks Before Opening a Pull Request

The full build checks the app, worker and Node types before bundling.
To reproduce the main CI checks, run

```bash
pnpm run format:check
pnpm run lint
EARTH_DETAIL=public/earth-detail.bin LUNAR_SWEEP=1 CORRECTION_SWEEP=1 pnpm run test
pnpm run build
```

The unit run uses an in-memory catalogue. To repeat the cloud save and
archive tests against a temporary PostgreSQL 16 cluster on Ubuntu, use

```bash
pg_virtualenv -v 16 bash -eu -c '
  export TGU_TEST_DATABASE_URL="postgresql://127.0.0.1:$PGPORT/$PGDATABASE"
  pnpm exec vitest run tests/cloud.test.ts tests/archiveTransfer.test.ts
'
```

For the full end-to-end suite, including all screen sizes, run

```bash
bash tests/ci/install-browsers.sh chromium chrome webkit
TGU_SCREEN_MATRIX=1 pnpm run test:e2e
```

CI runs the HTTP project once and splits each browser into eight groups.
The [workflow](.github/workflows/checks.yml) sets Playwright's shard
weights to keep the control tray and thrust tests apart. The landing
flights, mission flights, Orbit lessons and survey saves each run on
separate runners. To reproduce Chrome's second group after a build, run

```bash
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS=9:4:7:6:5:6:3:8 pnpm run test:e2e --project=chrome --shard=2/8
```

Append `--list` to check which tests a group contains. Playwright assigns
whole files by test count, so adding tests can move a long file to another group.

The browser jobs use `pnpm run bundle` to build the same production files
while the separate `checks` job runs the full build. The workflow
also runs the control, planner, Earth Return and five-browser release checks.

## Coding Standards

- **Physics first:** Keep simulation state in SI units and float64 (double precision). Camera-relative float32 belongs only at the GPU boundary.
- **Strict TypeScript:** Avoid `any` unless unavoidable, and explain why in a comment.
- **No per-frame allocations** in hot simulation or render loops.
- **Determinism:** Use the project's explicit seeded PRNG rather than `Math.random()`.
- **Attribution & licenses:** Before adding any third-party dependency, texture, font, or catalogue data, verify license compatibility and record its provenance in [CREDITS.md](CREDITS.md).
- **Commits:** Use [Conventional Commits](https://www.conventionalcommits.org/) (for example, `feat(ui): ...`, `fix(physics): ...`, `docs: ...`).

## Pull Requests

- Keep pull requests focused and reviewable.
- Include screenshots or short captures for visual, shader, or UI changes.
- Reference any related issue in the PR description.
