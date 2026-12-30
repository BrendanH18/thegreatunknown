# G62 · Venus as the first survey

**Venus alone pays for the drive and leaves enough fuel for two jumps
and docking. The game did not explain that route.** On `afeb16f6`, the
[arrival objective](hint.png) said **Target Earth**.
Selecting Earth changed it to **Autopilot → Fly to… → Earth**. That
[transfer was refused](refused.png) at 3,540 m/s required and 692 available
after margins. **Flights → Space stations** confirmed there was no station.

## Flight from an empty guest profile

1. Open `/play`, choose **Fly on my own** and **Fly silent**. Skip both
   home surveys. **Maps → Autopilot → Fly to… → Venus** quoted 5,375
   of 6,118 m/s, 254 days to arrival and 1,100 kg estimated after margins.
   Choose **Engage**, then **Fast-forward transfer coasts** at 100,000×.
   The ship spent 16,860.69 kg of its 18,000 kg. The guest save held zero
   surveys and 1,139.31 kg in a 386 × 20,199 km orbit.
2. Keep or reselect Venus. **Scan** within 1,000 km earned 4 data.
   **Collect** required a pass within 500 km. I coasted to apoapsis,
   saw collection refused and used **Autopilot → Coast to → Periapsis →
   Engage**. Each coast took 3 h 11 min of game time and cost zero fuel.
   At 386 km, Collect earned 2 resources.
3. **Flights → Upgrades → Review jump drive → Buy upgrade** spent 2 data
   and 1 resource. Reload restored the sample and the drive.
4. **Maps → Galaxy → Lalande 21185 → Review jump → Confirm jump** left
   639.31 kg. This was the first **Can visit** result. The [Sol quote](cooldown.png)
   blocked a second jump during cooldown. Return to flight for 60 seconds
   unpaused, then repeat with **Sol**. Each fare was 500 kg. The ship
   arrived 400 km above Earth with 139.31 kg.
5. Follow **Low fuel → Flights → Space stations**. Meridian was 20 km
   away. **Quote transfer → Confirm transfer** cost 3.66 kg. **Guided
   approach**, **Pace** twice and **Capture** left 107.75 kg.
   **Service ship** and reload restored the berth with
   18,000 kg and one survey.

## Finding the route

**Flights → New & saved flights → Survey guide** correctly suggested
selecting Venus, scanning, collecting and buying the drive. After purchase
it suggested **Review Scanner 1**. The HUD still said **Target Earth**.
Neither explained that two paid jumps lead back to service. At Lalande
after cooldown the HUD said **Select a survey target**.

I repeated the journey with taps in Chromium at 390 × 844. From the
Survey guide I opened **Galaxy atlas → Filter list** to reveal Lalande.
Its guide said **Select World 1** both before and after cooldown.
**Galaxy atlas → Sol** still worked. The [serviced berth](serviced.png)
survived reload. These observations precede G61.

## Pre-fix engine purchase

In a separate fresh Chromium flight at 390 × 844 using taps, I scanned and
collected on the first pass. I bought **Main engine 1** despite the
[shortfall warning](engine-review.png) also seen on desktop. It cost
3 data and 1 resource. After reload the [drive was disabled](engine-restored.png)
with **Need 1 data**. The balance was 1 data, 1 resource and 1,139.31 kg.
The survey guide suggested **Check range to Moon**. All eight planet
transfers had **Engage** disabled. The cheapest was Earth at 3,540 m/s
with 717 available after margins. There was no earlier backup or trade-in.
At this revision [driveTrade](../../../../src/game/upgradeCosts.ts) only
applied to the distant start.

This blocks the guided route tested here. I did not test manual transfers.
The **Heat shield 1** preview also warned of a shortage of one resource.
I cancelled that preview.

## Reproduction

The [standalone journey](../../../../tests/m6-onboarding/venus-return.pw.ts)
checks the drive-first route. It records the displayed advice, quotes
and fuel in `venus.json` alongside screenshots in Playwright's output.

```sh
pnpm run bundle
pnpm exec playwright test -c tests/m6-onboarding venus-return.pw.ts
```

Both desktop runs passed on `bx_5rswbmy5` with the same figures to 0.01 kg.
Chromium took 6.2 minutes and WebKit 2.7 minutes. The bundle, typecheck,
scoped ESLint and Prettier passed. Desktop screenshots came from a Chromium
160 playthrough at 1280 × 800, Low, software WebGL2.

The [lunar clock](../../../../tests/lunar/clock.ts) scheduled animation
timestamps. Game controls issued every command. The game wrote all saves.
The [storage helper](../../../../tests/e2e/flightStorage.ts) read the guest slot.
This covers one departure window. Native devices, cloud saves and unaided
player discovery remain untested.
