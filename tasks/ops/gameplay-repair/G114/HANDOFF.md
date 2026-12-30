# G114 · Portrait cockpit during a custom burn

A pilot could arm a custom burn and lose sight of the ship's instruments.
The layout depended on the tutorial reaching Countdown or Firing. A
pilot's own plan instead showed Guidance active, an unanswered invitation
or Replay. After Abort the flight log could still cover the display,
even when the HUD occupied less than 15% of the screen.

[The cockpit layout](../../../../src/ui/compact.css) now follows the
visible burn guidance. Abort stays at the right of the four readings
through Hide tips. The log uses the space above the physical display and
the lesson sits below the sight. When time warp returns, Replay uses the
same space as the lesson. The shortest narrow screens put time warp
below the sight instead. [Sound choices](../../../../src/ui/flightSpace.css)
open on either side of the sight during a burn on short screens.
See [sound during alignment](after/busy-armed-320x480-sound.png) and
[sound after Abort](after/busy-aborted-320x480-sound.png).

## Chromium examples

| Flight | Instrument pixels covered | HUD share | Captures |
| --- | ---: | ---: | --- |
| Armed, 390 × 844 | 6,192 → 0 | 26.13% → 10.42% | [Before](before/busy-armed-390x844.png) · [After](after/busy-armed-390x844.png) |
| Armed, 320 × 480 | 2,250 → 0 | 26.87% → 13.64% | [Before](before/busy-armed-320x480.png) · [After](after/busy-armed-320x480.png) |
| Hide tips, 390 × 640 | 28 → 0 | 17.75% → 9.77% | [Before](before/busy-hidden-390x640.png) · [After](after/busy-hidden-390x640.png) |
| Then Abort, 390 × 640 | 1,776 → 0 | 14.41% → 9.39% | [Before](before/busy-aborted-390x640.png) · [After](after/busy-aborted-390x640.png) |
| Abort directly, 390 × 844 | 0 → 0 | 17.41% → 11.16% | [Before](before/busy-direct-390x844.png) · [After](after/busy-direct-390x844.png) |
| Invitation unanswered, 320 × 480 | 0 → 0 | 28.37% → 12.98% | [Before](before/offer-armed-320x480.png) · [After](after/offer-armed-320x480.png) |

The [WebKit captures](after/webkit) include the invitation during
alignment and the objective after the Abort message clears. Compare
them with the [original views](before/webkit). Each measured flight image
has a matching transparent `-mask.png`. Expanded sound is shown separately.

## Reproduction

1. Start the tutorial from `/play` or leave the invitation unanswered at
   `/play?mode=sol`. Scan Earth, collect dust and switch to cockpit.
2. Use Maps → Orbit, set Prograde to 20 m/s, then Add burn → Execute
   next burn. Keep the controls tray closed.
3. Check the readings during alignment. Tap Hide tips and confirm Replay
   lesson appears while guidance still shows 20.00 m/s remaining.
4. Tap Abort burn. Check Burn aborted and the return of the objective
   after the message clears. Tap Replay lesson and check Inspect plan.
5. Repeat and tap Abort burn directly with the lesson or invitation
   visible. Check that Inspect plan remains available.

The temporary Boat copy of [lesson-view.pw.ts](../../../../tests/m6-onboarding/lesson-view.pw.ts)
started each journey with `armCustomBurn`. At each step it set 390 × 844,
320 × 480 and 390 × 640 in order, advanced five ticks at each size,
and ran `opening` with the projected `instrumentFace` and the compact
layout check. The final run also tapped the centre of Abort at 320 × 480
for the direct path. The original comparison tapped directly at the
helper's starting size before resizing. The lead owns the permanent tests.

## Checks

In the [frame counts](frames.csv), 44 of 72 baseline frames failed at
least one gate. Twenty covered the projected instrument face and 36
exceeded the HUD budget. All 72 corrected frames passed. The highest
occupancy was 20,958 of 153,600 pixels (13.64%) with the tutorial active
at 320 × 480 in Chromium. All measured controls were at least 44 CSS
pixels in both dimensions. Checks covered the centre and four inset
corners of the touch targets, the four guidance values, and the expanded
sound controls in 32 additional views. The `extra` rows record another
60 passing WebKit layout and mask checks at 390 × 480, 320 × 640,
375 × 580, 470 × 680 and 360 × 780.

All eight custom-burn cases passed. Twelve existing Playwright cases
also passed across both browsers, covering survey, the editable plan,
missed ignition, partial burn, cockpit feedback through cutoff, Abort,
retiming and completion. The bundle and scoped Prettier checks passed.
ImageMagick reproduced the occupied and covered counts for all 16
retained masks. All 35 exported files matched the Boat Git object IDs.

```sh
pnpm run bundle
pnpm exec prettier --check src/ui/compact.css src/ui/flightSpace.css
xvfb-run -a pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts \
  lesson-view.pw.ts guided-view.pw.ts --workers=2 \
  --grep 'cockpit feedback.*portrait|cockpit stays clear after|a pilot can stop|an unarmed plan|first tutorial survey|an aborted custom burn'
```

Boat `bx_3jxrejdk` retained its `188d7c91` build stamp. The comparison used
source, tests, tools and public files from `3484f59c`, then the CSS from
`6af9d429`. Chromium and Linux WebKit used emulated touch, software WebGL2,
Low detail, DPR 1, standard colours, 14 px base text and the initial sound
choice. Native devices, display cutouts and larger text remain unverified.
Boat confirmed deletion of the disposable sandbox at 13:05 UTC.
