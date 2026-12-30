# G68 · Moon departure in short portrait flight

The invitation and early tutorial measurements below describe this
revision. [G75](../G75/HANDOFF.md) closes those gaps through Collect.

On the [G64 route](../G64/HANDOFF.md), Chromium went from
[29,751 pixels](../G64/burn.png) (19.37%) to [22,907](chromium/burn.png)
(14.91%) at tick 6,576. The limit at 320 × 480 is 23,040 pixels.
The [art direction](../../../../docs/ART_DIRECTION.md#how-to-measure-an-open-view)
counts normal powered flight as well as coasting, with drawers closed.
Each view must pass individually, including persistent prompts, reticle,
shadows, touch controls and sound. Expanded controls, critical alerts,
pause, loss, maps and dialogs are separate checks.

[Compact styles](../../../../src/ui/compact.css) apply under 388 px wide,
480–600 px high, when guidance uses the compact Autopilot layout and
the lesson is offered or replayable. The guidance row and scan range use
the instrument text outline. The four labelled readings keep their places
through ignition. Disengage fits on one line even beside the warp controls.
Frame, Flights and Replay lesson use underlined text. Fuel, the survey
action and Autosave paused retain dark backings. No game logic, sound
placement or active tutorial changes.

## Recheck

Use the production bundle and run
`pnpm exec playwright test --config=tests/m6-onboarding/playwright.config.ts guided-view`.
The [test](../../../../tests/m6-onboarding/guided-view.pw.ts) starts a fresh
guest at /play → Fly on my own → Maps → Autopilot → Moon → Engage.
It uses the lunar test clock to hold each frame without pausing.
The [existing measurement](../../../../tests/m6-onboarding/view.ts) counts
every nonzero alpha pixel. Each linked frame has a same-name JSON record
and a corresponding `-mask.png` alongside it.

| State | Tick | Chromium | Linux WebKit |
| --- | ---: | ---: | ---: |
| Free flight | 8 | [22,243 · 14.48%](chromium/own.png) | [21,989 · 14.32%](webkit/own.png) |
| Guided coast | 328 | [21,101 · 13.74%](chromium/coast.png) | [21,105 · 13.74%](webkit/coast.png) |
| Aligning | 1,168 | [22,929 · 14.93%](chromium/aligning.png) | [22,922 · 14.92%](webkit/aligning.png) |
| First firing | 6,560 | [22,903 · 14.91%](chromium/firing.png) | [22,912 · 14.92%](webkit/firing.png) |
| G64 comparison | 6,576 | [22,907 · 14.91%](chromium/burn.png) | [22,906 · 14.91%](webkit/burn.png) |
| Cockpit firing | 6,584 | [22,870 · 14.89%](chromium/cockpit.png) | [22,878 · 14.89%](webkit/cockpit.png) |

At [first firing](chromium/layout.json), the smallest button dimension was
44 CSS px, Disengage measured 70.2 × 44 and the 16 px fuel number and
label had at least 10.59∶1 contrast over white. The test checks corners
and centres, the accessible save warning and a real disengage to 0%.
[White background check](chromium/daylight.png) ·
[Sound choices](chromium/speaker.png) · [Controls](chromium/controls.png) ·
[After Disengage](chromium/disengaged.png).

The Escape pause and resume probe showed 0% while still held at the
resume tick. After 16 ticks the [375 × 568 view](chromium/tall.png)
showed 100% again, with 25,802 occupied pixels (12.11%). A rotation to
[480 × 320](chromium/wide.png) passed the hit and overlap checks. No
alpha result is claimed for that landscape view.

## Limits and separate failures

The lesson invitation still exceeds 15% at 320 × 480. A separate Chromium
probe launched /play?mode=sol and left the invitation in place. It measured
[17.29% on entry](invitation/offer.png), [16.87% coasting](invitation/coast.png),
[18.04% aligning](invitation/aligning.png), [18.03% firing](invitation/firing.png)
and [23.26% in cockpit](invitation/cockpit.png). The cockpit invitation
sits over the upper console. The [375 × 568 burn](invitation/burn-375.png)
passed at 13.41%. [Sound options](invitation/options.png) remained reachable.
The separate /play → Start tutorial route also exceeded the threshold
with its full instruction card and highlighted Scan action at tick 8
([Chromium 25.94%](chromium/tutorial.png) and [WebKit 29.61%](webkit/tutorial.png)).
These failures are outside the passing free-flight route above. The
instructions and controls remain present.

Boat `bx_86sr5423` ran production code from `a965303b` on the `9d04003c`
dependency snapshot, whose Git revision appears in the JSON. The invitation
probe preceded removal of an unused text shadow on icon-only warp buttons.
Captures use software WebGL2, Low, DPR 1, emulated touch, 14 px base type,
standard palette and sound undecided. Native hardware, different fonts
and all other display sizes remain unverified. The smallest passing margin
was 111 pixels.

Both guided-view cases and all 18 compact-flight and autopilot-hud browser
cases passed. A conflicting Vite preview prevented one suite start. The
rerun used a single preview. Type checking and scoped ESLint and Prettier
passed. The sandbox was deleted and a subsequent lookup returned 404.
