# G194 · Recovering an interrupted survey by touch

On `37b9b41e`, the Enceladus flight pointed to Approach at 94.8 m/s
of drift. The [refusal](before.png) sent the pilot to Descend and hover.
After Rate and Zero rates, the mission briefly pointed to Approach and
then said **Cut thrust → Orbit** while Rate was braking.

With G192's `d4f5f1c1` on that base, the pilot could reach each next
control without scrolling. These are full flight captures from Chromium
at 320 × 480.

| Flight | Visible instruction and result |
| --- | --- |
| [Warp returned to 1×](arrival.png) | Impact risk · Landing → Rate → Zero rates |
| [4.055 km gap, 94.8 m/s drift](manual.png) | Mission · Rate → Zero rates |
| [Tried Approach early](refused.png) | Drift > 80 m/s · Modes → Rate → Zero rates. The ship stayed in Manual. |
| [Tapped Modes, then Rate](rate.png) | Mission · Slowing to 75 m/s · Pace 4×. Zero rates and Pace 1× appeared together. |
| [Tapped Zero rates and Pace](slow.png) | Drift rose to 105.9 m/s during the turn, then fell. At 79.0 m/s the deck still showed Slowing to 75 m/s and Pace 4×. |
| [3.443 km gap, 75.0 m/s drift](ready.png) | Mission · Auto → Approach. Auto returned to view. Tapping Auto and Approach started the descent. |
| [1.519 km gap, 75.4 m/s drift](lower.png) | Approach stayed active. No return to Rate. The autosave warning sat above the deck. |

The deck's Pace is separate from the 1× time warp in the header. After
engagement I used the Pace control to reach 16×. The flight still showed
Approach at 507.9 m and 59.7 m/s when I stopped. This UI check ends
before touchdown.

## Reproduction and coverage

I used a temporary Playwright test with the existing
[firstReading setup](../../../../tests/e2e/manual-coast.spec.ts) and
[clock adapter](../../../../tests/lunar/clock.ts). It restored the
earned Enceladus save, selected Survey course, filled the draft, added
the burn and executed it. I tapped Abort burn 440 ticks after Firing
appeared, with 76.65 m/s left on the 14.7 s burn. After five seconds
I increased warp four times and waited for the Landing warning. I opened
Flights → Landing controls and tried Approach before following the cue.
The clock held simulation time between advances. The low-detail preset
used the real flight, mission, terrain, fuel and landing controllers.
From the first Auto tap through the retry I checked button size and hit
points before tapping screen coordinates.

The [committed panel tests](../../../../tests/landing-deck/panel.pw.ts)
use the production panel on a blank canvas with supplied readings,
mission steps and command responses. They check text, drift, fuel,
44 px targets, hit points and the emitted commands. The
[390 × 844 WebKit view](tall.png) keeps Rate directly available after
refusal. On the short phone the extra tilt and site row can scroll out
of view. The actionable warning and fuel remain visible. These are
emulated touch viewports. Physical devices and real-time reaction
delays were outside this check.

The new short-phone test reproduced the earlier Auto variable error in
all three engines. G192 fixed that and the Rate reveal in `55efad07`,
then added Modes to the visible refusal on short phones.

## Verification

Boat `bx_q5yudvht` used the existing dependencies. The production
bundle, Chromium flight, TypeScript checks, scoped ESLint and Prettier
passed. Vite initially rejected a second dev server during the flight.
Once the flight finished, all 195 panel tests passed, 65 each in Chromium,
Firefox and WebKit. Boat returned 404 after deletion.

```sh
pnpm run bundle
pnpm run typecheck
node_modules/.bin/eslint tests/landing-deck/panel.pw.ts --max-warnings 0
node_modules/.bin/prettier --check tests/landing-deck/panel.pw.ts
node_modules/.bin/playwright test --config tests/landing-deck/playwright.config.ts panel.pw.ts --reporter=list --workers=3
```
