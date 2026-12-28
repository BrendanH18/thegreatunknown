# G111 · Abort during a custom burn

At 471 × 511 in Chromium, the centre of **Abort burn** hit **Hide tips**
when the pilot had started the tutorial and armed a 20 m/s burn. The
lesson disappeared and the log still said “Burn armed · steer to cancel”.
With the invitation unanswered, Abort worked but the invitation covered
the guidance readings. Both versions obscured readings at 600 × 800 and
720 × 540 as well.

| Cockpit at 471 × 511 | Before | After |
| --- | --- | --- |
| Active tutorial | [Armed](before/busy-471x511.png) · [Tap](before/busy-tapped.png) | [Armed](after/busy-471x511.png) · [Tap](after/busy-tapped.png) |
| Invitation unanswered | [Armed](before/offer-471x511.png) · [Tap](before/offer-tapped.png) | [Armed](after/offer-471x511.png) · [Tap](after/offer-tapped.png) |

In `83ba5551`, [guidance.css](../../../../src/ui/guidance.css) reserves
the row above the instruments whenever burn guidance is visible. The
lesson moves below the sight. With guidance hidden, a saved plan or
missed ignition still uses the top row. This changes only the existing
split-screen cockpit rule for closed controls. Autopilot has its own layout.

## Replay

1. Open `/play` and choose Start tutorial. For the invitation, open
   `/play?mode=sol` and leave the lesson alone.
2. Scan Earth, collect dust and switch to cockpit. Open Orbit through
   Maps. Using the lesson's Open Orbit button accepts the invitation.
3. Set Prograde to 20 m/s, tap Add burn and Execute next burn. During
   alignment, check the four readings, Abort and the tip actions.
4. Tap the centre of Abort. Look for “Burn aborted”, manual control and
   Inspect plan. The unfired burn remains available for editing.

The [Playwright cases](../../../../tests/m6-onboarding/lesson-view.pw.ts)
check the centre and four inset corners of each target across all three
sizes, then touch the screen at the centre of Abort at 471 × 511. The
test requires guidance to close, the log to confirm the abort and the plan
to stay accessible. The baseline probe recorded overlaps and continued
through the tap so the failing action was visible.

Four additional Chromium probes held a single size throughout the flight.
The centre tap disarmed both the active tutorial and the unanswered
invitation at 600 × 800 and 720 × 540. These disposable variants used
the same controls and abort assertions as the permanent tests.

## Evidence

The [frame counts](frames.csv) cover both Chromium and Linux WebKit.
Each of the 16 corrected frames met the 15% HUD budget and left the
instrument face clear. The largest share was 35,107 of 240,681 pixels
in Chromium after aborting with the invitation unanswered. The Chromium
[before](before) and [after](after) folders include the larger layouts.
[WebKit](webkit) shows the two armed states at 471 × 511. The transparent
masks use the suffix `-mask.png`. The two baseline tap pictures record
the outcome only. All exported images and the CSV matched their Boat
originals by Git blob ID.

Boat `bx_d4274u87` used the prepared `188d7c91` checkout and retained
that build stamp. The source, tests, tools and public files were updated
to `cde595e8` before comparison. The corrected run added the G111 styles.
The final test also explicitly requires visible guidance at each size.
Both browsers used emulated touch, software WebGL2, Low detail, DPR 1,
standard colours, 14 px base text and the initial sound choice. Native
devices, display cutouts and alternate text settings remain unverified.

The build, typecheck, scoped formatting, lint and `git diff --check`
passed. All eight Playwright cases passed, four per engine, including
the normal tutorial through ignition and cutoff, time warp, a saved plan
and missed ignition. Boat returned 404 for the disposable sandbox after
deletion on 28 December at 12:34 UTC.

```sh
pnpm run bundle
pnpm run typecheck
pnpm exec prettier --check src/ui/guidance.css tests/m6-onboarding/lesson-view.pw.ts
pnpm exec eslint tests/m6-onboarding/lesson-view.pw.ts
xvfb-run -a pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts \
  --workers=2 lesson-view.pw.ts --output=artifacts/g111-verify \
  --grep 'Abort stops|missed ignition|cockpit feedback.*tablet'
```

The G111 custom burn trials covered split screens only. For the separate
Hide tips action see [G113](../G113/HANDOFF.md). The
[combined captures](../EVIDENCE.md) cover the other layouts.
