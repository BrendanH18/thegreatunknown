# W1 · M6 survey guide

Private branch `feat/w1/m6-release` starts at `4cc0372a387503c111174bea3b03befe1a33c7eb`.
Initial binding `894caf258bc465f57a1b16f97457e13de28803ed` uses W7's
`campaignHint` and W8's `createSurveyGuidance`. Source and regression fixes
are in `b045c01b58aa0a3befc0803fbe4cda0a97804454`. Later changes through
`4248f63275b61abe47c55ba2605008e182270faf` concern only browser coverage.
The integrated game also has the lead's later M5 parking-orbit refusal and
W3's galaxy exit handling in `journeyPanels.ts`. Preserve both.

## Behaviour

- `src/flight/journeyPanels.ts` reads the pilot's current state just before
  entering Flights, then checks it when the menu can show advice. Only an
  adopted, visible and connected flight with the same passage can show it.
  Closing retires a pending read, even on a close and reopen between frames.
  Existing slot recovery, companion resolution, visit accounting, jump checks,
  service and pause restoration stay with their M5 owners.
- `src/flight/surveyGuide.ts` reads the committed flight. It authenticates
  voyage mode, seed and home ID against the live journal and home, then
  rechecks the authority and journal identities, decision, time, frame and
  target. It preserves the pilot's original pause in the observation.
  A scan already active at zero progress yields a cancellation note after
  opening the menu. A changed decision yields no offer. No command, purchase,
  journal mutation or new save field comes from the adapter. Sandbox keeps
  free service without campaign advice.
- `src/flight/lesson.ts` limits the invitation and replay to Earth's frame.
  A lesson already accepted can still show its safety warning.

## Boat verification

All checks ran on `bx_5zmzfgae` in a clean detached `~/tgu`. Evidence stays
in `O=/home/user/w1-m6-1736`. pnpm 10.34.5 reported the frozen lock current.
The production build includes three TypeScript checks. Vite retained its
large-chunk warning.

- The first binding with W7 `481a7278` and W8 `e12f3494` passed the build
  and 56 regressions. Both production journeys passed on `95c80583` plus
  W8 `2937b398` and W1 `a4f5558f` (`journey-02`).
- `b43ce369` with `894caf25..b045c01b` produced `fc386d77`. Build, lint,
  formatting, 71 tests and both production journeys passed (`journey-03`).
  Adding `78035d50` to `0a0a98af` produced `b666aec3`. The wider 88-test
  run and both journeys passed, including the paid desktop return
  (`journey-04`, 6 minutes).
- Adding `4248f632` to `292aa967` produced detached
  `1c164d4f5b8e5fcbf3ee6dad7367ea92fb90f08d`. Build, lint, formatting,
  90 tests in ten files, two cancellation checks and 16 Chromium regressions
  passed. The latter include preserved and damaged slots, replacement,
  keyboard focus, Earth Return, the locked-drive atlas and a cancelled
  upgrade. See `build-09.log`, `unit-05.log`, `lint-06.log`, `format-06.log`,
  `journey-06.log` and `menus-02.log`.

The following commands produced that result. Choose fresh output
directories for reruns because Playwright clears them.

```sh
sfw pnpm install --frozen-lockfile
pnpm run build
sfw pnpm exec vitest run tests/m6-guide src/flight/actions.test.ts src/flight/journeyService.test.ts src/game/tutorial.test.ts tests/m5-travel tests/m5-route src/flight/journeyOrbit.test.ts src/game/guide.test.ts tests/m6-progress/journey.test.ts
sfw pnpm exec eslint --max-warnings 0 src/flight/journeyPanels.ts src/flight/lesson.ts src/flight/surveyGuide.ts tests/m6-guide
sfw pnpm exec prettier --check src/flight/journeyPanels.ts src/flight/lesson.ts src/flight/surveyGuide.ts tests/m6-guide
sfw pnpm exec playwright test -c tests/m6-guide/playwright.config.ts --grep 'during a scan' --output="$O/journey-06"
sfw pnpm exec playwright test --project=chromium --workers=1 tests/e2e/flight-menu.spec.ts tests/e2e/flight-menu-preserved.spec.ts tests/e2e/m4-flight.spec.ts tests/e2e/m5-galaxy.spec.ts tests/e2e/m6-flight.spec.ts --output="$O/menus-02"
```

The lead's integration `8a46a6eca1079b5be9cbfecd97815f3e915e232c`
included the complete W1 change. With no local patches, the frozen
install, build, 90 tests, lint and formatting passed again
(`install-10.log`, `build-10.log`, `unit-06.log`, `lint-07.log`,
`format-07.log`). The full W1 browser command was
`sfw pnpm exec playwright test -c tests/m6-guide/playwright.config.ts --output="$O/journey-07"`.
All four tests passed in 5.8 minutes. The final packet is `journey-07/`,
`journey-07.log` and `verified-07.json`. The latter records SHA-256 hashes
for all 15 original PNGs.

## Production journey

The test opens `/` on the local production preview and uses player controls
with clean Chromium profiles. No game state is injected. On `8a46a6ec`,
the 13 journey PNG headers matched the DPR 1 viewports in `guide.json`,
eight 1280×720 desktop frames at High and five 390×844 emulated touch frames
at Low. Both projects reported WebGL2, the expected build and no page errors.

1. Fly silent → Pause → Flights → New & saved flights. The guide said
   “Review flight when ready”. Escape on desktop and Return to flight on
   touch left the pilot paused.
2. Resume → select Moon → open the guide. “Select Earth” left Moon selected.
   Keyboard Escape folded the guide. Dismiss returned focus to Return to
   flight. Saving revision 1 kept the guide dismissed. Galaxy atlas and
   flight had no guide mounted.
3. Start The Great Unknown at seed 42. “Scan World 1” pointed to
   `gen/1/10,-1,1/0/start/p0`. New flight hid the current guide.
   Start Sandbox → Service → Refuel → Cancel. No campaign guide appeared.
4. Load Sol Campaign → confirm the saved Moon selection → select Earth →
   “Scan Earth”. The pilot scanned and the guide changed to “Collect orbital
   dust”. Upgrades showed 4 data and 0 resources. Fuel stayed at 18,000 kg.

The desktop run added a paid return. The pilot collected Earth dust, bought
the first jump drive, then reviewed and confirmed a 500 kg jump to Ran
(`hyg/16496`). The guide said “Select World 1” at arrival and after loading
revision 2 in that system. Both readings identified Ran's local body, with
17,500 kg aboard and no Earth lesson. After the cooldown in unpaused flight,
a second confirmed 500 kg jump to the visited Sun restored the invitation
and “Review the journal”. Fuel was 17,000 kg. See frames `06-arrival`,
`07-restored-away` and `08-revisit`.

The separate cancellation test reached the menu with the scan still at zero.
Only the cancellation note appeared. Escape restored focus and an enabled
Scan control. Upgrades showed 0 data and 0 resources. Both native-size
`cancelled.png` files are under `journey-07`.

## First failures

- Two integration builds stopped on `HTMLElement.hidden` being typed as
  `boolean | string` in the lunar draft and the disclosure respectively
  (`build-02.log`, `build-04.log`). W6's correction in `b25f1a25` and
  W8's `2937b398` resolved them.
- The first delayed-menu tests (`unit-01.log`) exposed two defects. A new
  journal with the same seed and decision could pass the old comparison.
  A close and immediate reopen during slot inspection could strand a busy
  menu. The adapter now checks identity without retaining the journal,
  and a fresh menu retires the old inspection even inside one frame.
  The new test's partial archive type, inline type import and formatting
  also needed corrections (`types-02.log`, `lint-02.log`). All passed on
  the corrected revision.
- Vite refused a second preview while the paid flight still owned the
  first one (`menus-01.log`). No fixture ran in that attempt. Subsequent
  preview checks ran in sequence.
- The phone passed the first live scan cancellation check. On software
  desktop the scan finished between Playwright commands, so the menu
  correctly offered dust (`journey-05.log` and preserved failure context).
  The corrected probe activates the real Scan, Flights and first choice
  buttons in one browser task before any frame can advance that scan.

## Remaining scope

Desktop and emulated touch evidence is from Boat software graphics.
I checked interactions, focus, disclosure visibility, viewport fit and
capture metadata. Physical Apple devices, native GPU output, screenshot
assessment, release suites, hosting and independent approval remain with
the lead. No evidence was copied off Boat.

`boat stop bx_5zmzfgae --exact` completed without forcing shutdown at
2026-12-16 18:10:23 UTC. `boat snapshot latest bx_5zmzfgae` reported
completed generation 65 (`30a01e24-225c-4886-90a3-a2149a23c306`).
`boat info bx_5zmzfgae` confirmed the stopped state and snapshot
verification at 18:10:23.290 UTC.
