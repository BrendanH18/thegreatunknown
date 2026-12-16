# M6 · A complete survey flight

Integrate W1 through W10 from their [assigned cards](../w1/m6-release.md)
over M5 at `4cc0372a387503c111174bea3b03befe1a33c7eb`. The delivery branch is
`feat/ops/m6-release`. The lead owns the bindings, shared documentation,
review follow-ups, reproducibility and release. Build and test on bx_mpxzr7yd
and bx_myeykjbm. Serve the verified package from a separate Boat machine.
Record substitutions in [the inventory](../../ops/SANDBOXES.md).

## What to play

- Start in Sol. Measure a lesson, scan Earth, sample and rename it. Review,
  cancel and buy an engine. Replace the existing save with consent.
- From a **fresh** Sol, select the Moon and fly the four suggestions using
  the ordinary forecast, draft and execute buttons. Check that the new
  flight stays bound. Check fuel, one survey and one collection.
- Start The Great Unknown with seed 42. Survey the ocean, buy a drive,
  cancel the first review, then pay for a survey trip to a rocky planet.
  Rename it and match journal entries, dates, spent fuel and the ledger
  after loading a save.
- Use Sandbox services after a paid jump. Check that both campaigns remain
  available. Try sound, silent flight, cockpit view, the guide and a short
  phone layout. Inspect the screenshots against the visual direction.

## Verification on Boat

Build from a clean detached checkout of the exact commit. Use fresh output
directories. Keep ordinary local previews and their browser processes in a
loopback-only network namespace. The install and shell tests run in the
normal sandbox. Do not run more than one preview at once on a machine.

```sh
sfw pnpm install --frozen-lockfile
pnpm run format:check
pnpm run lint
pnpm run test
pnpm run build
pnpm run test:e2e
pnpm run typecheck
node tools/notices/verify.ts
node tests/host-https.ts --local
node src/render/probe.mjs
sfw pnpm exec playwright test -c tests/m6-flight/playwright.config.ts
sfw pnpm exec playwright test -c tests/m6-moon/playwright.config.ts
```

To exercise a public build use `node tools/check-host.ts "$M6_PREVIEW"`
from a separate build of the same SHA. Run the three-mode journey with
`M6_PREVIEW` exported as that HTTPS origin. Keep evidence with `OUT` set
to a fresh directory. The Moon program always uses the local build.
The worker handoffs describe the optional focused programs.

Review all changes since M5, including the map, forecast warnings, early
cancellation and the clean-checkout catalogue comparison. The full
architecture, playable journey and visual review apply to this candidate.
Record the first failures and exact fixes. Keep native-device claims separate.
