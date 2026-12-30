# G21 · Emergency fuel on final approach

On `286adcf3`, a stock Exploration ship took the G11 Earth tow with
an empty tank. From the 160 m staging point it flew **Guided approach**
for 30 s, **Abort** for 30 s and **Guided approach** for 30 s. At 67.75 m
the tank was empty again, closing at 0.505 m/s with 1.46 m of offset.
The jets could no longer correct either error. Inside 1 km there was no
tow, capture or service available in that state. Closing the controls
and restoring the flight kept the empty tank. Continuing to coast brought
the ship to the safety fender, which deflected it without a visit.

## Recovery

In **Flights → Space stations**, choose **Request 40 kg of emergency fuel**.
The station supplies the same reserve as a tow. The request clears held
jets and refreshes the fuel and Δv readings. Time, position, velocity,
attitude, spin, guidance mode and hull condition stay unchanged. A pilot
can resume **Guided approach** or fly manually, then choose **Capture**
and **Service ship**. A ship already inside the capture gate can dock dry.

The live `canSupply` flag and `supply` command require an empty tank,
a valid free ship and local piloting range (at most 1 km from the collar).
The command rechecks the current state. It cannot add to even a fraction
of a kilogram, accept a quote, move the ship, record a visit or repair
damage. A second depletion needs another explicit request. Fast drift,
spin or long manoeuvres can still exhaust the reserve. Beyond 1 km the
original quote and tow rules apply. The save format is unchanged.

## Checks on Boat bx_k6rw3tfa

The journey test flies the abort sequence, saves and restores, tries
unavailable actions and verifies the supply before flying to the berth.
Safety cases include invalid ship state, stale requests, range, pause,
queued jets and dry capture. The station deck checks keyboard, touch,
gamepad and control reachability.

```sh
pnpm exec vitest run src/physics/meeting.test.ts src/physics/ports.test.ts \
  src/ship/dockPilot.test.ts tests/portJourney.test.ts tests/portSafety.test.ts \
  tests/stationPayload.test.ts tests/landingJourney.test.ts \
  tests/flightCheckpoints.test.ts tests/surveyJourney.test.ts tests/autopilot/transfer.test.ts
pnpm exec playwright test -c tests/port-deck/playwright.config.ts
```

All 148 selected simulation and integration cases and all 39 panel cases
in Chromium, WebKit and Firefox passed. Scoped ESLint and Prettier passed.
The production build passed type checking and emitted the existing large
chunk warning.

## Browser evidence

A temporary Chromium probe loaded the dry Exploration save from the
journey test through guest IndexedDB in the production bundle. It used
Enter at 1280 × 800 and touch at 390 × 844, then flew Guided approach
at 16×. Capture left 27.23 kg on desktop and 27.01 kg on the phone layout.
Both pilots chose Service ship and reloaded at Meridian with one visit
and 18,000 kg. These runs used Linux software graphics and simulated
viewports. Native hardware and account sync were outside this check.

- [Desktop request](evidence/1280-dry.png)
- [Touch request](evidence/390-dry.png)
- [Fuel receipt with Capture still disabled](evidence/390-supplied.png)
- [Ready for capture](evidence/390-ready.png)
- [Serviced berth after reload](evidence/390-restored.png)
