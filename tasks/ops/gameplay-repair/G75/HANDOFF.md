# G75 · A first survey and Moon departure on a short phone

At 320 × 480 the [invitation](offer.png) keeps the welcome, a short
description, Start lesson and Skip. The [tutorial](tutorial.png) pairs
the survey step with Tap Scan and a journal explanation. The amber ring
stays on the whole survey button. Cancel and Collect use the same layout.
The longer directions return on rotation. After an aborted custom burn
the [hint](custom.png) points to Orbit and explains what Skip keeps.
Inspect plan reopened the 20 m/s edit with the time field marked for repair.

The [guided cockpit](cockpit.png) puts the invitation below the sight,
clear of the overhead instruments. The warning next to Hide tips stays
visible while the engine fires. Hiding tips kept thrust at 100% and
Disengage cut it to zero. Opening the [sound choices](coast-cockpit-sound.png)
leaves the lesson buttons reachable. The [daylight check](daylight.png)
shows the instrument outlines over white. Fuel and Autosave paused keep
their own backings. The smallest allowed touch target is 44 × 44 CSS px.

## Production measurements

Run `pnpm run bundle` and then
`pnpm exec playwright test --config=tests/m6-onboarding/playwright.config.ts guided-view`.
The [test](../../../../tests/m6-onboarding/guided-view.pw.ts) uses the
[existing counter](../../../../tests/m6-onboarding/view.ts) and lunar
clock. At each accepted tick the unscaled mask counts every pixel with
nonzero alpha, including the speaker. Each frame must fit 23,040 pixels
before rounding. The [G68 failures](../G68/HANDOFF.md#limits-and-separate-failures)
are unchanged in that record.

1. Leave the invitation untouched on `/play?mode=sol`. Open Maps →
   Autopilot → Moon → Engage. Check both views and the sound choices,
   then Hide tips and Disengage.
2. Choose Start tutorial from `/play`. Start and cancel a scan, skip
   and replay, then finish the survey in cockpit. Rotate to 480 × 320.
3. Start the tutorial again. Scan, collect and open Orbit. Add a 20 m/s
   prograde burn, execute, abort after two seconds and inspect the plan.

| State | Tick | Chromium | Linux WebKit |
| --- | ---: | ---: | ---: |
| Invitation | 8 | [19,034 · 12.39%](offer.png) · [mask](offer-mask.png) | 19,037 · 12.39% |
| Moon coast | 328 | 22,150 · 14.42% | 22,141 · 14.41% |
| Coast in cockpit | 336 | 22,176 · 14.44% | 22,180 · 14.44% |
| Aligning | 1168 | 22,979 · 14.96% | [22,960 · 14.95%](aligning.png) · [mask](aligning-mask.png) |
| First firing | 6560 | 22,953 · 14.94% | 22,966 · 14.95% |
| Powered chase | 6576 | 22,957 · 14.95% | 22,960 · 14.95% |
| Powered cockpit | 6584 | [22,920 · 14.92%](cockpit.png) · [mask](cockpit-mask.png) | 22,932 · 14.93% |
| Start tutorial | 8 | 19,147 · 12.47% | [19,126 · 12.45%](tutorial.png) · [mask](tutorial-mask.png) |
| Scanning | 216 | 22,627 · 14.73% | 22,573 · 14.70% |
| Replay in cockpit | 500 | 19,144 · 12.46% | 19,125 · 12.45% |
| Collect in cockpit | 760 | 21,842 · 14.22% | 21,796 · 14.19% |
| Abort custom burn | 388 | [21,625 · 14.08%](custom.png) · [mask](custom-mask.png) | 21,572 · 14.04% |

## Evidence and limits

[Frame metadata and counts](results.json) include the original independent
flight route in both engines. All 36 measured frames passed. The closest
was Chromium alignment, with 61 pixels to spare. Changing the digits,
font, display scale or device can change the result. The expanded sound
menu and white background are separate visual checks. The remaining
lesson, other display sizes and native hardware have no new coverage
claim here.

Production code `906271c5` ran on Boat `bx_fhkac5kc` with the prepared
`9d04003c` dependencies. Verified the source, tests, tools and public
Git trees against the commit. Built the exported files with the commit
as `GITHUB_SHA`. Both browsers used software WebGL2, Low, DPR 1, emulated
touch, 14 px base type, standard palette and the initial sound choice.

Seven production cases passed on the first final run. Linux WebKit exited
while creating a browser context for the invitation route. That case passed
in isolation on the same bundle. Type checking, scoped ESLint and Prettier
passed. An earlier version before the custom-plan change and the final
survey styling passed 45 compact-flight, compact-speaker, autopilot-hud
and hud-cadence checks across Chromium, Chrome and Linux WebKit. A Vite
preview lock prevented an earlier suite start. The sandbox was deleted
and a subsequent lookup returned 404.
