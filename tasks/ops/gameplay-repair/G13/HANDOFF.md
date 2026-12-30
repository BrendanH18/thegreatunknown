# G13 · Finding a fuel stop

The lead owns the HUD call to `stationHint(session)`. Keep flight messages,
warnings, lessons, active assignments, landing and station controls ahead
of it. Fall back to the journal objective when the helper returns
`undefined`. It never changes the saved completion marker.

After both samples, the first lunar return cue reads **Fuel for Earth ·
Flights → Space stations** below half a tank. It prompts a price check
because the cost depends on the orbit. Elsewhere the cue appears
below the preferred 1,100 kg transfer reserve. The Survey guide keeps the
next action and adds the station name, quote path and docking controls.
An unaffordable jump takes priority over an optional purchase at a fuel
stop. The guide uses the fitted jump fare.

The station must orbit the current primary in Sol. A distant station has
no visible pose. Within 1 km, approach controls replace the quote. An
empty tank there cannot request a tow or power the jets. No hint promises
a route, a tow or a successful capture.

## Boat evidence

Tested on `bx_javpxub3` at `920b1301` with the G11 code and tests from
`17262422` applied only to the Boat copy. All 439 repository tests in
this selection passed, plus five temporary integration probes. Type
checking, scoped ESLint and Prettier checks passed.

```sh
pnpm exec vitest run --silent=true src/game src/physics/meeting.test.ts \
  src/autopilot/transfer.test.ts tests/m6-progress/journey.test.ts \
  tests/portJourney.test.ts tests/surveyJourney.test.ts
```

* The stock transfer fixture reached the Moon with 3,925.23 kg. After
  sampling, the cue named Earth and the guide named Far Lantern. The
  station quoted a paid 2,120.23 kg transfer. Taking the direct Earth
  leg instead quoted 1,100 kg left and arrived with 1,140.95 kg. The
  cue cleared, completion persisted in the journal and the drive offer
  remained available.
* Four probes read both hints during G11's restored Earth and Mars
  journeys at 32 kg and 0 kg. The guide offered Quote transfer, switched
  to Guided approach after reload at 160 m and cleared the station advice
  at the serviced berth with 18,000 kg.

The probes used simulated flight and real game controls without a browser.
The lead will check the combined HUD on desktop and touch.
