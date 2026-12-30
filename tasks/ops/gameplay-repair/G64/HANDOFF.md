# G64 · Critical warnings and short portrait readings

> **Later changes**
> [G68](../G68/HANDOFF.md) remeasures the short portrait burn after
> the layout change. The [current guidance display](../lead/choose-hold.png)
> also distinguishes automatic steering from Face target.

Impact, terrain and empty-tank warnings use a red edge, dark backing and
bold text in the existing status region. Other flight cautions have an
amber heading. A temporary log message keeps its usual styling. The order
of messages, warnings and objectives is unchanged.

| Live Chromium flight | Before | After |
| --- | --- | --- |
| Dry Earth orbit, hold Space at 1220 × 790 | [Fuel empty](empty-before.png) | [Fuel empty](empty.png) |
| Outbound dry ship on an impact course, hold Space | [Impact](hazard-before.png) | [Impact](hazard.png) |
| Fly on my own at 320 × 480 | [Four rows](own-before.png) | [Two rows](own.png) · [Rates](rates.png) |
| Autopilot → Moon → Engage, first firing | [Departure](burn-before.png) | [Departure](burn.png) |

The [phone regression](../../../../tests/e2e/compact-flight.spec.ts)
resumes a dry lunar fixture in [orbit](chromium-dry.png) and on
[approach](chromium-impact.png). It checks contrast, the status role,
release, priority and clear controls. The survey check verifies two
single-line readings and the accessible description. A separate check
with the colour-safe palette and Controls open passed at [320 × 480](tray-320.png),
[480 × 320](tray-480.png), 568 × 320 and 390 × 844.

Boat `bx_7xvg29bf` used the production bundle of `8dde8e00` before and
after G64 over the `9d04003c` dependency snapshot shown in the build stamp.
Captures use software WebGL2, Low, DPR 1 and emulated touch on phones.
Type checking, scoped ESLint and Prettier, and 17 guide tests passed.
Chromium and Linux WebKit passed 27 of 28 compact, entry and recovery
cases on the first run. WebKit crashed creating the survey test context.
A fresh run passed that test, the warning test and the lunar hover save
check. The sandbox was deleted.

## Remaining visibility risk

The [alpha check](../../../../tests/m6-onboarding/view.ts) counted 153,600
pixels per phone frame. The normal coast passed at 14.48%. The guided
departure with Disengage and Autosave paused failed the 15% threshold at
19.37% on both builds. Guidance and saving controls are unchanged. This
check used the test clock, chase view, standard palette and sound undecided.
Native phone rendering remains unverified.

| Tick | Before | After |
| --- | --- | --- |
| 8 · coast | [22,247](own-before.json) · [mask](own-before-mask.png) | [22,243](own.json) · [mask](own-mask.png) |
| 6,576 · firing | [29,755](burn-before.json) · [mask](burn-before-mask.png) | [29,751](burn.json) · [mask](burn-mask.png) |
