# W10 · M0 tooling

Run on the assigned Boat fork with Node 24.22.1, pnpm 10.34.5 and sfw 1.16.1.
From a clean checkout with the base browsers installed, run
`sfw pnpm install --frozen-lockfile`, then `pnpm run format:check`,
`pnpm run lint`, `pnpm run test`, `pnpm run build` (includes strict typecheck)
and `pnpm run test:e2e`. Playwright starts dev on loopback and preview on
0.0.0.0:4173. Keep dist immutable during preview and host only that port.
The static preview accepts Boat's .on.boat.dev suffix. Dev does not.

Ignored Pi evidence in `artifacts/w10/tooling/` includes the exact tested SHA,
versions, build sizes, two policy tests, four HTTP checks and six browser
checks with screenshots. Chromium 160, Chrome 151 and Linux WebKit 27.2
exercised isolated shared memory and the 360×740 JavaScript-disabled
fallback. Navigation timings are single local loads of the bootstrap.
Hosted HTTPS, real device performance and the W2 renderer remain separate.

## Pinned packages from npm

- MIT — three and @types/three 0.187.0, @types/node 24.19.5, Vite 8.4.2,
  Vitest 5.1.2, ESLint 10.17.0, @eslint/js 10.0.1, typescript-eslint 8.75.0,
  Prettier 3.10.2 and pnpm 10.34.5.
- Apache-2.0 — @dimforge/rapier3d-compat 0.21.0, @playwright/test 1.66.0
  and TypeScript 6.0.3. The ESLint parser requires TypeScript below 6.1.
  Use the project compiler. Rapier's declarations require ESNext.Disposable.
- Three and Rapier are unmodified and absent from the bootstrap bundle.
  The integrator must add their attribution to CREDITS.md before distribution.

## Integration

W2 can replace src/main.ts and clear #startup on successful initialization.
Keep canvas#space, #hud, the accessible fallback and the title. Name worker
entries *.worker.ts. Colocated Vitest tests use *.test.ts or *.spec.ts.
The pre-existing contracts are excluded from formatting pending a lead pass.
They remain linted and typechecked.

Boat CI listed no jobs or installation entry for this repo after the initial
pushes. The owner must enable repository access for the existing Boat
installation and verify the workflow. Fork results do not establish CI success.
Browser CDNs, Chrome and OS package sources fall outside Socket Firewall Free
coverage even with the wrapped Playwright command.

The lead integrated the A001 revision and A002 cards, included all contracts
in formatting, scoped ESLint globals to the Boat probe, added preliminary
software credits and required a restrictive script CSP on production preview.
These changes supersede the initial formatting exception.
