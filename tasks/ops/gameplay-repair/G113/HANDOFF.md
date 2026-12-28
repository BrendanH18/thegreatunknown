# G113 · Hide tips during a custom burn

At 471 × 511 in Chromium, deliberately choosing **Hide tips** left the
20 m/s burn armed, as promised. The flight log then covered the
target reading. After **Abort burn** the sound choice covered the
right side of the display. Both the active tutorial and the unanswered
invitation had the same failure.

| Action | Active tutorial | Unanswered invitation |
| --- | --- | --- |
| Hide tips | [Before](before/busy-hidden.png) · [After](after/busy-hidden.png) | [Before](before/offer-hidden.png) · [After](after/offer-hidden.png) |
| Abort burn | [Before](before/busy-aborted.png) · [After](after/busy-aborted.png) | [Before](before/offer-aborted.png) · [After](after/offer-aborted.png) |
| Wait for the objective | [Before](before/busy-coast.png) · [After](after/busy-coast.png) | [After](after/offer-coast.png) |
| Replay lesson | [After](after/busy-replayed.png) | [After](after/offer-replayed.png) |

The closed split-screen cockpit rule excluded Replay, the state entered
by hiding tips. In `79faf758`, [guidance.css](../../../../src/ui/guidance.css)
keeps that layout through Replay. Feedback and sound stay on opposite
sides of the sight. When the abort message expires, the objective takes
its place. Guidance retains the upper row while the burn is armed.
The rule covers closed cockpits 471–760 px wide and over 510 px tall,
excluding Autopilot, landing, station, pause and open dialogs.

## Reproduction

1. Start the tutorial from `/play`, or open `/play?mode=sol` and leave
   the invitation unanswered. Scan Earth and collect orbital dust.
2. Select cockpit and use Maps to open Orbit. Set Prograde to 20 m/s,
   add the burn and execute it. During alignment choose **Hide tips**.
3. Check the burn readings, the physical display and “Burn armed”.
   Tap **Abort burn**. Check “Burn aborted” and the return to manual
   control, then wait for the next objective.
4. Tap **Replay lesson**. The unfired plan is still available through
   **Inspect plan**.

The [regression](../../../../tests/m6-onboarding/lesson-view.pw.ts)
checks the centre and inset corners of Abort before tapping it and
requires the log to confirm cancellation. Both new cases stay at
471 × 511 from launch through Replay. The existing direct Abort tests
share the same setup and still tap the centre with tips visible.

## Evidence

The [counts](frames.csv) record every nontransparent HUD pixel and the
subset over the projected instrument face. The 15% limit at this size
is 36,102 pixels. Chromium originally covered 958 instrument pixels
when armed and 3,004 after Abort. The six-second coast was also over
budget even though the instruments were clear. The original Chromium
probe replayed immediately after Abort, with a separate delayed probe
for the active tutorial. The corrected tests wait six seconds in both
cases. Each live PNG has a matching `-mask.png` in the same folder.

All 16 corrected [Chromium](after) and [WebKit](webkit) frames left
the instrument face clear. The largest occupied area in the new cases
was 26,695 of 240,681 pixels in Chromium after hiding tips. All 46
exported images and the counts matched the Boat files by Git blob ID.

The build, typecheck, scoped Prettier and ESLint checks and
`git diff --check` passed. All 12 browser cases passed, six per engine.
The 80 measured frames across those cases stayed within budget and
clear of the instrument face. Coverage included direct Abort, time warp,
a saved plan, missed ignition and the normal tutorial through ignition,
cutoff and the measured apoapsis gain on the tablet layouts.

Boat `bx_vac7z399` retained the dependency snapshot's `188d7c91` build
stamp. Source, tests, tools and public files were updated to `3a70c852`
before the baseline bundle. The final CSS and test blobs matched
`79faf758`. Chromium and Linux WebKit used emulated touch, software
WebGL2, Low detail, DPR 1, standard colours, 14 px base text and the
initial sound choice. Native devices, cutouts, other text settings and
layouts beyond split screen remain unverified here. Boat returned 404
after deletion at 12:48 UTC on 28 December.

```sh
pnpm run bundle
pnpm run typecheck
pnpm exec prettier --check src/ui/guidance.css tests/m6-onboarding/lesson-view.pw.ts
pnpm exec eslint tests/m6-onboarding/lesson-view.pw.ts
xvfb-run -a pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts \
  --workers=2 lesson-view.pw.ts --output=artifacts/g113-verify \
  --grep 'Hide tips|Abort stops|cockpit feedback.*tablet|missed ignition' --reporter=list
```
