# F6 · Real minutes

**Time to fly** accounts for falling mass and rounds outwards. Nearby burns wait at 1×. Longer waits use 100,000× coasts plus 11 s to slow down and 90 s to align (55 locally). Refusals, uncertain capture and live steering get no estimate. **Duration** becomes **Burn left** during firing, stopping at zero. No changes outside F6.

## Flights

E3’s headless Boat scripts, fixed planning clock, default coasts, 60 ticks/s from Engage to handback. A and B use E3’s jump arrivals. The last five routes are new.

| Route                   | Time to fly (min) | Flown (min:sec)          |
| ----------------------- | ----------------- | ------------------------ |
| Earth → Moon            | 7–13              | 8:27                     |
| Moon → Earth            | 7–13              | 10:58                    |
| Ganymede → Callisto     | 6–12              | 10:26                    |
| Titan → Saturn          | 8–14              | 11:44                    |
| Distant planet → moon A | 8–14              | 8:15                     |
| Distant planet → moon B | 5–11              | 7:25                     |
| Earth → Venus           | 12–18             | 14:52                    |
| Earth → Mars            | 14–20             | 19:16                    |
| Earth to 2,000 km       | 3–4               | 3:07                     |
| Io → Europa             | 6–12              | **13:24**                |
| Dione → Tethys          | 5–11              | 8:47                     |
| Earth to 600 km         | 2–3               | 2:07                     |
| Earth → Jupiter         | hidden            | refused, fuel            |
| Mars → Phobos           | no quote          | refused, no stable orbit |

Io → Europa needed four extra burns. Kept the five-minute correction allowance and warned in How it flies. With Fast, Venus took 11:27 and Mars 13:25. Long transfers say “without Fast”.

## Verification

Before changes, two guidance tests showed Duration while firing and Chromium’s phone test found no minutes row. Typecheck, bundle, changed-file lint and Prettier passed. All 188 related Vitest cases and 30 Playwright tests passed. In Chromium and WebKit, Moon and Mars estimates fit alongside Engage at 1440×900, 390×844 and 844×390. Six Chromium captures show quotes and a live burn. No physical phone or slow-device timings.

## Proposed text for INTERFACES.md

Time to fly estimates real minutes with default coasts and 1× burns. Extra corrections can take longer. Burn left counts down in game seconds.
