# G20 · Guest campaign through Meridian

> **Later changes**
> The berth now includes direct save, mission and departure controls
> [as shown in G27](../G27/HANDOFF.md). Arrival and remaining fuel in
> transfer plans are estimates.

Run the [campaign test](../../../../tests/m6-onboarding/campaign.pw.ts)
from the repository root on Boat. The two transfers take minutes with
software rendering, so this lives in the optional onboarding suite.

```sh
pnpm run bundle
pnpm exec playwright test --config tests/m6-onboarding/playwright.config.ts campaign.pw.ts --project chromium
```

The test starts with an empty browser profile at `/play`. It chooses
**Fly on my own**, scans and collects at Earth and the Moon, checks
the lunar fuel advice and flies directly home. It buys the jump drive,
pays for a trip to Lalande 21185 and reloads. It checks the origin in
the Atlas and the cooldown before paying for the jump to Sol. The pilot
accepts a paid Meridian transfer, uses Guided approach, captures and
services the ship. The test checks the transfer debit before the jets
fire and reads the saved berth and tank after capture and service.

The [test clock](../../../../tests/lunar/clock.ts) advances animation
timestamps. The flight computer controls warp and runs the burns. The
test uses the Low graphics preset and reads the guest slot through
[flightStorage](../../../../tests/e2e/flightStorage.ts). It never
writes a save directly, injects a ship state or alters the simulation.

## Verification

Boat `bx_764596zu` used the integrated game sources from `c85cb3d2`,
including the G12 and G13 advice, with the test on `286adcf3`. The
earlier game sources at the test's branch point lack those prompts.
The bundle, type checking, scoped ESLint and Prettier checks passed.

In desktop Chromium at 1152 × 736, the [sampled Moon](moon.png) showed
3,904 kg aboard and **Fuel for Earth · Flights → Space stations**. The
[return quote](return-quote.png) named Far Lantern and estimated
1,100 kg remaining after margins. The direct transfer reached a
385 × 38,573 km Earth orbit with
1,138 kg on the HUD. The two samples and surveys left 10 data and
4 resources before the drive purchase and 8 data and 3 resources after it.

After reload at Lalande 21185, the Atlas showed about 637.95 kg aboard
and 60 seconds of cooldown. Each jump cost 500 kg. The [Meridian
quote](meridian.png) offered a 3.65 kg transfer from 20 km with 138 kg
aboard. Capture became available with 106 kg displayed. The [serviced
ship](serviced.png) and the guest save both showed a full 18,000 kg tank
at the berth. Both surveys survived.

One full run passed in 8.2 minutes. Each run records seven screenshots
in Playwright's test output. This covers a single departure
schedule, desktop Chromium and local guest saves. Other departures,
touch, WebKit, native hardware and cloud saves were outside this run.
The Boat was deleted after retrieval.
