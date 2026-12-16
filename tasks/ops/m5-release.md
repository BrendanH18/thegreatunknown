# M5 · The playable galaxy

The lead integrates the ten M5 assignments on `feat/ops/m5-release` over
Earth Return `7fd98c9bdff176f416e1890d1fb777dc6838c9ea`. Use a temporary
Git index in the coordination checkout on pi5. Only the lead edits shared
contracts and the connection between subsystems. Use bx_mpxzr7yd for
the build and verification, bx_myeykjbm for additional flight checks and
bx_vxakbg6e for HTTPS staging. Keep the live M4 server available until
the handover. Record lease changes in the coordination log.

## Player checks

- Open the atlas, search the real catalogue and view a star in detail.
  Show the source of measured and estimated values. Galaxy light is
  background. Only resolved addresses are destinations.
- Navigate between real samples at local and Galactic scale. Check the
  logarithmic orbit ruler and preview a binary without advancing flight.
  Verify positions, labels and touch controls at desktop and phone sizes.
- From Sandbox seed 0, cancel a jump, confirm it separately, fly at the
  first binary, search for its companion and return to Sol. Verify payment,
  cooldown across a reload, the visited home and the new visit in the atlas.
- Compare generation bytes in Chromium, Firefox and WebKit, both visit
  orders. Check the live sky, renderer retirement, gravity and forecast
  parity, including close passes over the new M4 relief at high warp.
- Use [the visual direction](../../docs/ART_DIRECTION.md). Keep screenshots
  at native viewport size. Record costs and any evidence limits.

## Run from a clean detached commit on Boat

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
node tools/universe/cells.probe.mjs
node tools/universe/neighbourhood.probe.mjs
node tools/universe/formation.probe.mjs
node tests/m5-canonical/voyage.mjs
sfw pnpm exec playwright test -c tests/m5-navigation/playwright.config.ts
sfw pnpm exec playwright test -c tests/m5-flight/playwright.config.ts
```

Use distinct output directories. For local serves on shared boxes use a
loopback-only network namespace as in the W10 handoff. Run the host check
against the same build and set `M5_PREVIEW` to that HTTPS origin for the
hosted journey. Record first failures and fixes. Request the whole change
for main with explicit architecture, gameplay and visual decisions.
