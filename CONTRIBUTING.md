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

*(Note: project agents and CI must prefix package installs with Socket Firewall: `sfw pnpm install --frozen-lockfile`.)*

## Checks Before Opening a Pull Request

Run the standard checks locally and make sure everything passes cleanly:

```bash
pnpm run format:check
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
```

For browser end-to-end tests (requires Chromium, Chrome, and WebKit):

```bash
bash tests/ci/install-browsers.sh
pnpm run test:e2e
```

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
