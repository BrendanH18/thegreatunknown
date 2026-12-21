# Station payloads

Base `706bfe56`. The scanner, jump quote, survey guidance and upgrade
previews use the current outfit. Missing equipment and the standard
payload keep stock performance. Finish has no effect.

- The spectrometer multiplies scanner range and progress per unpaused
  second by 1.5, including at scanner level zero. A range loss still
  cancels the scan. Dust stays at 500 km. Discovery awards, upgrade
  prices, purchased levels and journal fields are unchanged.
- The relay charges `400 / level` kg and starts a `48 / level` second
  cooldown. It cannot unlock a drive or change an existing cooldown.
  Only labels round the fare. Selecting or docking at a station blocks
  both the quote and the final jump action. A nearby unselected port
  does not block departure.
- The journal shows equipped figures for current and next levels and
  for the purchase confirmation. A payload change invalidates an open
  upgrade review even if the underlying survey record is unchanged.

## Integration

The lead supplies `Flight.outfit` and `Flight.station` in tick, preview,
departure and presentation snapshots, carries the outfit through passage
and restore, and passes `outfit: t.current().outfit` to `book.update` in
`src/flight/journeyPanels.ts`. Check the stock lunar advice in
`src/physics/lunarPlan.ts` against the equipped scan range.

Deck can import `spectrometerBonusPercent` and `relayDiscountPercent` from
`src/game/payload.ts`. The same module provides `scanRange(level, outfit)`
in metres, `scannerScale(level, outfit)` and `jumpCost(level, outfit)`.
Continue to use the full jump quote for authorization.

## Boat verification

On `bx_zyxjwm45`, 40 focused tests passed in four files. The wider run
passed all 573 tests in 58 files. The production build passed all three
TypeScript projects and Vite. Vite warned about chunks over 500 kB.
ESLint with zero warnings allowed, Prettier and the Git whitespace check
passed on the changed sources and tests.

```sh
pnpm run build
pnpm exec vitest run --maxWorkers=2 --silent=true src/game src/ui src/flight tests/m5-route tests/m5-travel tests/m6-progress tests/m6-guide tests/m6-readout tests/stationPayload.test.ts
```

`tests/stationPayload.test.ts` uses the real journey exchange, flight
actions, ticks, arrival log and history verification with a supplied
outfit and a substitute view. It resolves HYG 16496 from the local
catalogue. A level-one Sol jump left 17,600 kg with the relay and
17,500 kg with stock equipment from 18,000 kg. The level-three relay
case spent exactly 400/3 kg, leaving zero. Selecting a station between
pricing and adoption rejected the jump, preserved the original snapshot
and allowed a paid retry.

Standalone Chromium fixtures exercised the HUD and journal at 1280 × 800,
390 × 844 and 640 × 320 with mouse and touch. The level-three scanner
reached 75% in 0.5 s at 5,500 km, awarded four data and showed dust
as out of range.
The fixtures checked the displayed figures, refit during review, prices,
one purchase dispatch and widths. The local ignored directory
`artifacts/stations/payload/` contains the fixture sources, build and test
logs, and twelve PNGs named by width and view. These checks exclude live
station controls, rendered space, v6 transfers and native device testing.
