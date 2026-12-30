# G45 · Reload on the way into Mars orbit

**Earlier estimates.** The captures below predate [G52](../G52/HANDOFF.md).
The 14,400 kg flight now marks the high point as uncertain. Reopening
the flight and flying straight through both keep about 535 kg on this
route. [G59](../G59/HANDOFF.md) tests a different, earlier reload with
a smaller fuel supply.

Both guests crossed from the Sun's frame into Mars's sphere of influence
in the bundled game. **Autosave paused** appeared as Autopilot aligned
for a correction. Chromium and WebKit gave the same readings.

| Fuel leaving Earth | When the game saved | Fuel saved | Estimate after reload | Fuel after capture | Mars orbit |
| ---: | --- | ---: | ---: | ---: | ---: |
| 15,500 kg | Disengaged before ignition | 3,030.89 kg | [500.24 kg](one-jump.png) | 534.85 kg | [209 × 24,807 km](arrival.png) |
| 14,400 kg | [Coasting after the correction](coasting.png) | 2,567.24 kg | [0.18 kg](risk.png) | 534.75 kg | 209 × 158,577 km |

**Flights → New & saved flights** confirmed the device save. During the coast
it also said **Autopilot off on load**. Reloading restored Mars as both
primary and target, with the saved fuel, 1× and no active guidance.
**Autopilot → Fly to…** had **Mars** selected under **Here · enter orbit**.
The plan showed the remaining capture, with fuel advice for Aster Vale
after arrival. The first pilot could engage with a one-jump warning.
The second had to accept the stranding risk again. The estimate allowed
for a deeper capture. The ship kept a fare by braking into a wider orbit,
1 km above the displayed upper estimate of 158,576 km at its high point.
Neither ship had a jump drive fitted.

Both captures fired at 1× and handed back control in orbit. After the
arrival message cleared, **Low fuel · Flights → Space stations** appeared.
A second reload preserved each orbit and tank. Following those directions
and choosing **Quote transfer** enabled **Confirm tow** at Aster Vale.
The test stops before accepting the tow.

## Reproduction

Use the [Playwright test](../../../../tests/m6-onboarding/capture-resume.pw.ts)
from the repository root with the frozen dependencies.

```sh
pnpm run bundle
pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts capture-resume.pw.ts
```

The [15,500 kg](../../../../tests/fixtures/archive/mars-inbound-15500.txt)
and [14,400 kg](../../../../tests/fixtures/archive/mars-inbound-14400.txt)
fixtures start 709,746 and 689,104 km from Mars's centre, outside its
577,232 km sphere. To prepare them I set the starting fuel in stock Earth orbit,
used `openJourney` with seed 1 and flew the Mars transfer at 60 ticks/s.
I took `log.snapshot()` on the first 20-tick sample coasting within 1.25
times the sphere radius. The test seeds each guest's interruption record
once. The game writes all later saves. The test schedules animation
timestamps with the lunar clock and uses game buttons for all commands.
Each case writes `capture.json` and screenshots in its Playwright output.

Boat `bx_wp7nk9a8` ran the game from `5962c62c` at 1280 × 800 on Low.
All four cases passed without retries in 8.4 minutes on Linux Chromium
160 and WebKit 27.2. The screenshots are from Chromium. TypeScript,
focused ESLint and Prettier passed. The sandbox was deleted. This checks
guest storage only. Real accounts and native devices remain untested here.
