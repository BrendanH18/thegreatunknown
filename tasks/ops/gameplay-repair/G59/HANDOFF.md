# G59 · Reload before the first solar correction

> **Later changes**
> The original warning did not name the risk in the confirmation.
> The [revised Mars review](../lead/mars-flyby.png) warns about missing orbit.

The [guest flight](../../../../tests/m6-onboarding/solar-resume.pw.ts)
starts just after leaving Earth's sphere of influence on a Mars transfer.
With Autopilot engaged and coasting, **Flights → New & saved flights**
showed [Autosaved on this device · Autopilot off on load](coast.png).
The guest slot had a new revision and digest. Reload restored the Sun
as primary, Mars as target, 1,981.95 kg of fuel and 1× with guidance off.

**Autopilot → Fly to… → Mars** showed [Capture at risk](risk.png)
and warned the ship could fly past Mars. The plan used all 1,260 m/s
available, including 66 m/s for corrections and 25 m/s for steering.
It showed 0 kg after margins and gave directions to Aster Vale. The
checkbox was clear and **Engage** stayed disabled until the pilot
accepted the risk again.

## Comparison with the uninterrupted flight

| Flight from 12,900 kg at Earth | Fuel after capture | Low × high above Mars |
| --- | ---: | ---: |
| [G54](../G54/HANDOFF.md) uninterrupted, repeated here | 31.87 kg | 210 × 117,799 km |
| G54 simulation reopened on the first Sun tick | 31.84 kg | 210 × 117,639 km |
| Chromium after 24 more ticks and a guest reload | 31.83 kg | 210 × 117,656 km |
| WebKit after 24 more ticks and a guest reload | 31.83 kg | 210 × 117,655 km |

Both browsers showed 1,942 kg after **Correct course to Mars**.
I chose **Fast-forward transfer coasts** for the long coast. The HUD
showed 1,939 kg as the computer prepared to brake. Both the course
correction and **Capture at Mars** fired at 1×. The [arrival](arrival.png)
gave way to **Low fuel · Flights → Space stations**. After another
reload the flight computer still showed a bound Mars orbit.

**Flights → Space stations → Quote transfer** offered a [free tow to
Aster Vale](tow.png). The ship had 23 m/s against 2,530 m/s required.
The tug offered 8.17 kg to bring the tank up to 40 kg for docking.
I chose **Confirm tow → Guided approach**, clicked **Pace** twice
and used **Capture** when it became available. The berth saved with
13.83 kg left in Chromium and 13.85 kg in WebKit. After **Service ship**,
a third browser reload restored the berth with 18,000 kg.

## Reproduction

```sh
pnpm run bundle
pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts solar-resume.pw.ts
pnpm run typecheck
pnpm exec eslint tests/m6-onboarding/solar-resume.pw.ts
pnpm exec prettier --check tests/m6-onboarding/solar-resume.pw.ts
```

For the [checkpoint](../../../../tests/fixtures/archive/mars-solar-12900.txt),
I set the stock ship to 12,900 kg at Earth before opening a seed 1
`sol` flight with `openJourney` and `arrive(earth, false)`. I quoted and
engaged the Mars transfer, stepped at 60 ticks/s with `log.switched()`
and took `log.snapshot()` on the first coasting tick in the Sun's frame.
That same run continued through capture for comparison. Fuel was never
edited after departure.

The browser test seeds the guest interruption record once. It accepts
the first quote and advances 24 ticks before checking the game's own
autosave. All subsequent loads use the game's saves. The lunar clock
schedules animation timestamps. Game controls issue all commands.
The test writes screenshots and `solar.json` in each browser's output.
The correction and pre-capture readings use whole kilograms from the
HUD. The other fuel readings come from the verified guest slot.

Boat `bx_qafrxpmg` ran the bundle from `979a3efb` including G54
(`cc5f1a4a`). Both cases passed without retries in 5.3 minutes at
1280 × 800 on Low with Linux Chromium 160 and WebKit 27.2. The
screenshots are from Chromium. TypeScript, scoped ESLint and Prettier
passed. The sandbox was deleted. This covers one Earth departure and
an early guest reload. It leaves delayed restarts, cloud accounts
and native devices untested.
