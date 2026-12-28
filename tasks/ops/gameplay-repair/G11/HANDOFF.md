# G11 · Emergency station tow

> **Later changes**
> The earlier quote called this an emergency tow. The current
> [Station tow](../lead/tow-portrait.png) describes the free trip and the
> remaining 160 m approach. A second tap cannot immediately accept it.

Choose **Flights → Space stations → Quote transfer**. An affordable quote
keeps **Confirm transfer**. If the ship cannot afford both burns and the
approach reserve, the same verified route offers **Confirm tow** and
**Cancel tow**. The quote shows elapsed time, tug Δv and any fuel added.
The station tug powers both burns for free and brings the tank up to 40 kg
only when below that level. This is about 20 m/s on the stock translation
jets. Turning and braking also use fuel.

Both commands replan at the held epoch. A changed quote requires a new
request. Confirmation advances the same clock, orbit and thermal model to
the normal 160 m staging point. Fly the last leg with **Guided approach**
or **Manual**, then choose **Capture** and **Service ship**. Only capture
records a visit. Existing saving rules apply at the berth or after closing
station controls in free flight.

## Integration

For a successful `planMeeting` result, `trip.tow` identifies an assisted
quote. Check its absence when asserting that a ship can pay for a trip.
`trip.fuel` remains the ship's debit, zero for a tow. `trip.tow.supply` is
the separate addition in kg. Only the `confirmTow` command accepts a tow.
Neither command can accept the other quote. These are live port contracts
only. No archive, cloud, mission or survey schema changed.

The existing safety gates still apply. The ship needs a safe bound orbit
at a Sol station, a clear computed path and more than 1 km of separation.
An empty ship already inside local docking range cannot request a tow.
The allowance covers the tested guided approaches. Extensive manual jet
use or a severe spin can exhaust it. The lead owns campaign hints, new
arrival budgets and the combined review.

## Verification on Boat bx_bn8x7962

At `8491d021` the stock Moon round trip reached Earth with 32.015 kg,
and the direct Mars flight arrived with 32.278 kg. A temporary probe using
the transfer flight fixture recorded both states. The committed journey
tests reuse the measured epochs, positions, velocities and attitudes,
with 32 kg and 0 kg at each world. They restore Exploration saves with
survey and sample credits and a damaged hull, cancel, requote, confirm,
save and reopen at staging, fly the approach, restore the berth and
service. At the fixture epochs the Earth tow took 14,439.14 s and left
14.83 kg after docking. Mars took 80,520.96 s and left 12.96 kg. The
tests also cover stale and mismatched confirmations, unsafe orbits and
paid versus dry trajectories at all five stations.

Type checking, scoped ESLint and Prettier checks passed. Vite built with
the large chunk warning. All 123 tests in the following selection passed,
as did all 36 station panel cases in Chromium, WebKit and Firefox.

```sh
pnpm exec vitest run src/physics/meeting.test.ts src/physics/ports.test.ts \
  tests/portJourney.test.ts tests/portSafety.test.ts tests/stationPayload.test.ts \
  tests/landingJourney.test.ts tests/flightCheckpoints.test.ts \
  tests/surveyJourney.test.ts tests/autopilot/transfer.test.ts
pnpm exec playwright test -c tests/port-deck/playwright.config.ts
```

## Browser evidence

A temporary Playwright probe resumed the guest saves through IndexedDB in
the production bundle. It cancelled the first quote, accepted the second,
used Guided approach at 16×, captured, serviced, and reloaded. Both slots
retained the survey, berth and 18,000 kg tank. The final desktop run used
Enter to confirm at Earth and docked with 14.94 kg. The 390 × 844 Mars
run used touch controls and docked with 13.26 kg. Quote times vary with the
coast before opening the panel. These are Linux Chromium runs with
software graphics, simulated viewports and guest storage. The Boat was
deleted after verification.

- [Earth with 32 kg, desktop](evidence/tow-earth-quote.png)
- [Mars with an empty tank, phone](evidence/tow-mars-quote.png)
- [Staged for approach](evidence/tow-mars-approach.png)
- [Ready to capture](evidence/tow-mars-ready.png)
- [Serviced berth after reload](evidence/tow-mars-saved.png)
