# M5 · Player journey and generated stars

Built detached integration `52746d9d406bd6bcc3d5f70305e4d00ebedf0355`
on Boat `bx_b9demucm`. Overlaid only W10 tests and probes. No change to
the game, seeds, progression, saves or build. Final test source
`969e1542c9ab328f79b8131bea50e8562d0992d7`.

## Repeat on the integrated release

Run from the repository root. Use a new output directory for each run.
The browser commands ran under Xvfb inside a loopback-only network namespace.
Leave `M5_PREVIEW` unset for local dist.

```sh
sfw pnpm install --frozen-lockfile
pnpm run build
sfw pnpm exec prettier --check tests/m5-flight tests/e2e/m5-galaxy.spec.ts tests/m5-canonical tools/universe/formation.probe.mjs
sfw pnpm exec eslint tests/m5-flight tests/e2e/m5-galaxy.spec.ts tests/m5-canonical tools/universe/formation.probe.mjs --max-warnings 0
sfw pnpm exec tsc -p tsconfig.node.json
sfw pnpm exec playwright test tests/e2e/m5-galaxy.spec.ts --workers=1 --output=artifacts/w10/m5-release/core
node tools/universe/cells.probe.mjs
node tools/universe/neighbourhood.probe.mjs
node tools/universe/formation.probe.mjs
node tests/m5-canonical/voyage.mjs
sfw pnpm exec playwright test -c tests/m5-flight/playwright.config.ts --output=artifacts/w10/m5-release/journey
```

## Evidence

- Build, focused lint, formatting and Node typecheck passed. The Sol
  inspection passed Chromium, Chrome and WebKit at `7cc8e4cd`. The final
  smoke has the same assertions with a separate overall test budget.
- All four probes passed Chromium, WebKit and Firefox. Five signed cells
  and three resolved systems matched across engines and reversed visits.
  The probe checks stellar estimates, original disks, lookup identity and
  companion orbits. The old formation digest initially failed. Reversing
  four M4 surface fields on 153 lava moons in a comparison copy recovered
  the old digest across 1,602 systems. Both digests were enforced. The first
  worker fixture lacked isolation headers and failed. Corrected and reran.
- The first desktop and touch flights reached the binary but expected
  Sol to be marked visited. Both showed **sun · Unvisited**. Starting near
  Earth records Earth's body ID. The runner now records Sol's badge, checks
  its exact ID and name and requires a verified binary visit after return.
  The first round trip passed both displays at `5d91cbb8`. The final runner
  coasts at 1× for 21 unpaused seconds because the cooldown uses real time.
- Final `journey3` passed desktop 1280×720 and touch 390×844. Time to
  verified visit was 121.47 s and 76.14 s respectively. Both pilots
  cancelled without a debit, travelled to `gen/1/0,10,0/1`, saw a locked
  return at 8 s or 14 s left, saved, reloaded and found the companion by
  ID. The return quote showed 0 s before commit. Fuel read 18,000 → 17,833
  → 17,833 restored → 17,667 kg. The sky submission counts were 7,171 →
  8,407 → 8,407 restored → 7,171. Neither page reported an exception.
  The lead is handling the initial Sol badge separately.
- Inspected all 18 transferred originals. In both Ran captures the last
  100 AU ruler label stacks its digits vertically. Reported to integration.
  Both Sol return frames still show the temporary refinement notice.

Original attempts, screenshots, commands and receipts remain under
`/home/user/tgu/artifacts/w10/m5-release/proof` on Boat. The sky mark
records submission of a matching star count. It does not prove individual
pixels. Touch uses Chromium emulation. No hosted or physical device claim.
The compact packet is under `artifacts/w10/m5-release` in the main Pi
checkout with both JSON receipts, 18 native PNGs, logs and checksums.
