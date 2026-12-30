# G84 · Returning from Jupiter

Implementation `85af79c9` on `45ac806a`. The repair changes refusal text,
the flight objective and eligibility for the existing return advice at
Callisto and Ganymede. It leaves prices, flight physics, the solver and
saved records alone. The UI does not run another transfer search.

## What the pilot can do

- A priced, unaffordable departure from a bound Jupiter orbit can now
  explain how to get to **Earth** even when the rejected target was
  Mars or another planet. A jump back to Sol arrives at Earth.
- Existing station and high orbit directions still apply when service
  could cover the deficit. If the pilot can already pay for both jumps,
  the advice uses the fitted fare, upgrade, trade or local survey as
  appropriate. An equipped pilot short of fuel can check Stormwatch.
- Otherwise the pilot can check Callisto, then Ganymede if Callisto
  cannot supply the missing data or dust. The advice excludes spent
  rewards, asks for a **new quote with two fares left**, and only asks
  for dust if the pilot needs it. With both surveys exhausted it points
  to saved flights. A pilot may still find another route.
- Bound orbits at the suggested moons now reach the return instructions.
  The HUD can guide a scan, collection, upgrade and two jumps. The tests
  cover a selected local survey, another selected target, an unbound
  approach, other moons and an affordable jump after the opening goals.

## Flight evidence

G16's earned [high orbit](../G16/evidence/high-orbit.json) has Engine 3,
Jump drive 1 and 17,500 kg after the lift. The real Mars refusal showed
6,560 m/s needed and 6,552 available after margins. The paid return via
Sol was visible with Engage disabled at 320 × 568 in both
[Chromium](transfer/chromium-jupiter-mars.png) and
[WebKit](transfer/webkit-jupiter-mars.png).

For the stock comparison the cockpit used the same orbit, epoch and
fuel with a separate Exploration journal. Mars required 6,560 m/s
against 5,949 available at departure and again 365 days later. At
+1,250 days it still required 6,240. Earth required 7,650 at departure.
At +3,650 days a Mars flight did succeed with just 33.39 kg left.
Later starts use `highOrbit(days)` on the same conic. These examples
cannot predict the earliest affordable date or a new departure orbit.

| Stock departure | Fuel in the quote | Fuel at arrival | Survey altitude |
| --- | ---: | ---: | ---: |
| Callisto | 2,085.48 kg | 2,222.82 kg | 138 km |
| Ganymede | 1,100 kg | 1,138.32 kg | 159 km |
| Callisto after 1,250 days | 2,159.11 kg | 2,292.19 kg | 145 km |

The production flight loop reached scan and dust range at both moons.
The Ganymede test also uses a validated prior journal with Earth and
Callisto sampled, Scanner 2, Shield 1, one data and two resources. A
scan alone pays the remaining cost of Jump drive 1 in that case.

Ten stock quotes for each moon used day offsets 0, 30, 180, 365, 730,
1,250, 1,825, 2,500, 3,650 and 5,000. All Callisto quotes preserved
two basic fares. Ganymede left only 500 kg at +30 and +5,000 days.
The 4,800 and 5,300 m/s checks round up observed costs of flights with
both fares left. They screen out low tanks using current mass, engine
and fare. Only the actual quote can settle affordability. At 10,000 kg
the Callisto quote left zero. Stormwatch offered a tow in the meeting
planner. The tow was not flown.

## Chromium guest flight

For a second browser check a temporary Playwright probe restored a
synthetic v3 guest checkpoint with G16's high orbit, stock equipment
and an empty ledger. It retained the Sol primary events for Earth,
Mars and Jupiter and targeted Earth. It recalculated the stock engine
budget and used the legacy recovery path without missions or a ship log.
The setup does not establish how a stock pilot would reach Jupiter.
From there the probe used flight controls, production simulation and
browser storage, advancing the clock in batches. No survey earnings,
fuel or jumps were injected during play.

1. The [HUD](transfer/chromium-stock-hud.png), [Mars refusal](transfer/chromium-stock-mars.png)
   and [Earth refusal](transfer/chromium-stock-short.png) directed the
   pilot to check Callisto. The [quote](transfer/chromium-stock-quote.png)
   left 2,085.61 kg after margins.
2. At 138 km, [Scan](transfer/chromium-stock-scan.png) and
   [Collect dust](transfer/chromium-stock-dust.png) earned four data
   and two resources. [Jump drive 1](transfer/chromium-stock-drive.png)
   cost two data and one resource. The ship still had 2,222.94 kg.
3. The [Survey guide](transfer/chromium-stock-guide.png) explained
   the two jumps and cooldown. Jumping to HYG 53879 left 1,722.94 kg.
   After the cooldown, jumping to Sol left 1,222.94 kg at
   [Earth](transfer/chromium-stock-home.png). Reloading the page
   restored Earth orbit, the same fuel and one survey in the v7 slot.

In isolation the Survey guide from the base revision at high Jupiter
orbit could suggest checking range to the distant selected planet while
the updated HUD offered Callisto. Reported to the lead for the parallel
work in `campaignHint.ts`. The committed cockpit test checks Survey
guide actions at Callisto through purchase of the drive.
The lead fixed the departure message in `1a3886f6` and verified the
[Chromium](../lead/chromium-jupiter-survey.png) and
[WebKit](../lead/webkit-jupiter-survey.png) views with the synthetic
stock flight. The Survey guide and the transfer refusal share the fare
and survey conditions.

## Verification on Boat `bx_as9f2hvk`

- `pnpm run typecheck` passed. Scoped ESLint with zero warnings and
  Prettier passed for all seven TypeScript files. `pnpm run bundle`
  passed with the Vite warning for chunks larger than 500 kB.
- The four focused Vitest files passed all 59 tests. An initial broader
  run had already loaded the previous wording when the scan-only test
  was added. It failed that assertion. The repeat used the committed
  versions of all seven files throughout. It passed all 894 tests in
  44 files with `pnpm exec vitest run src/autopilot src/ui/jumpReserve.test.ts src/ui/autopilotPrograms.test.ts src/game src/flight/autopilot.test.ts tests/autopilot tests/m6-progress tests/stormwatchDeparture.test.ts --maxWorkers=2`.
- All 33 Playwright checks passed for `tests/e2e/transfer-reserve.spec.ts`,
  11 each on Chromium, Chrome and WebKit with one worker.
  `TGU_TRANSFER_PROOF=1` saves the earned Jupiter refusal in
  `artifacts/transfer`.
- The separate guest probe printed one Playwright pass including reload.
  Its SSH session exited with status 143 after the test summary. The
  temporary probe was removed. No live accounts, hosted services or
  native devices were used.
- Compared the seven files on Boat against the Git tree byte for byte.
  Deleted the sandbox at 10:21 UTC on 28 December 2026 and confirmed
  that `boat info` returned 404.
