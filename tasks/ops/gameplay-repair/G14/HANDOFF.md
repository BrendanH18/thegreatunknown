# G14 · Earth Return

## Later changes

The opening image shows the earlier wording. See [G38's confirmation](../G38/confirmation.png)
and [G69](../G69/HANDOFF.md) for the revised message and refresh behaviour.

## Original check

From Sandbox, choose Flights → Earth Return → Fresh orbit. The
[confirmation](sandbox.png) names **Start Earth Exploration**, explains
which save becomes the local backup and leaves focus on **Back**.
After commitment the planner identifies Earth Exploration and offers
**Stay in orbit**. The message names the slot conditionally because this
panel does not read the pilot archive. No changes to launch consent,
save ownership, backup rotation, sync, physics or mission controls.

## Decision window

On Boat `bx_q33kmmhz`, Chromium with software WebGL2 and emulated touch
at 390 × 844, start from Earth, prepare, transfer and choose Begin return,
Brake and Approach. On `920b1301` before this change (Low, scale 0.5),
the offer held for 45 seconds at tick 23,310, 850.38 m above ground.
Wait started from that tick. Without further input the return ended at
tick 24,126 at 829.98 m. That is 13.6 seconds of flight time. Software
rendering stretched it to about 253 seconds of wall time. The final
screenshot timed out after the display reported Decision expired.

A temporary simulation repeated the approach after 1, 28, 162, 840,
1,800 and 3,600 ticks of initial coast. The elapsed flight time from
Wait to expiry varied from 12.62 to 19.03 seconds. The new briefing
keeps the existing hold, explains both outcomes and estimates time to
830 m from the displayed flight's unrounded clearance and vertical
speed. Pause refreshes that estimate before Resume.

On the revised phone flight (Chromium, software WebGL2, slow tier),
Playwright timed out tapping Pause although the capture showed a
paused flight. Retesting with Mesa llvmpipe at the original test
deadlines (Chromium, Low, 390 × 844), the [offer](offer.png) held at
tick 23,334 for a 20-second reading delay. At 852.35 m it estimated
14 seconds after Wait. [Pause](paused.png) showed 13 seconds remaining
at 849.92 m. Resume continued from the same tick, 23,431.
The full phone test passed on Mesa, including hover, landing, supported
contact, sunset, powered liftoff, the 20 m hover and restarting from
the saved orbit. An earlier Mesa run lost its SSH channel at Approach.

## Verification

All seven cases in `tests/e2e/m4-flight.spec.ts` passed in both Chromium
and Linux WebKit across focused runs, including the original survey
export after two restarts. The account fixture uses ordinary sign-in
because WebKit rejected the test helper's synthetic redirect.
For guests and simulated pilots, Back kept Sandbox active with the Moon
targeted. Both saves still matched after starting Earth Exploration.
Changing the target to Mars and reloading kept the Earth survey in
backup and left Sandbox intact. Both pilot cloud digests matched their
respective local flights.

Type checking, bundling, scoped ESLint and Prettier, seven focused
Vitest tests and the Chromium and Linux WebKit control checks passed.
The latter covered 1280 × 720, 390 × 844, 844 × 390, 568 × 320 and
320 × 480. No live Clerk session, native Apple device or uncoached
human playtest was involved. Recheck with the integrated entry and
autosave changes.
