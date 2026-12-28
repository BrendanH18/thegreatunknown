# G120 · Short portrait cockpit with Controls closed

Both OP62 concerns reproduced in flight. During a lunar climb or descent,
Lateral crossed the upper left of the ship's display. The lower edge of
Disengage crossed the right side. Disengage still worked. During an Earth
coast, the unanswered invitation and its actions obscured the first line
of readings. The same problem affected an armed manual coast.

[The layout change](../../../../src/ui/compact.css) keeps all three
steering values and Disengage in one row below the program title. The
full invitation now sits below the sight during coasts. Warp keeps its
controls and the flight log fits above the display. Opening sound during
steering also exposed a collision between Fly silent and Controls. The
short menu now clears Controls and the engagement message.

## Reproduction

* At 320 × 480 open `/play?seed=1&body=moon&lat=15&lon=112`. Tap Cut
  thrust, then Close surface flight. Closing alone leaves Rate active.
  Switch to cockpit and use Maps → Autopilot → Climb to orbit → Engage.
  Open sound, close it, check the readings during the climb, then tap
  Disengage. Repeat with Descend and hover from the same approach.
* Open `/play?mode=sol`, leave the lesson unanswered and switch to cockpit.
  Use Maps → Autopilot → Moon → Engage. Check 390 × 480 and 412 × 492,
  then Disengage. Repeat through Maps → Orbit with a 20 m/s prograde burn
  2,700 seconds ahead. Add the burn, execute it and tap Abort during coast.

## Evidence

Boat `bx_nmvh7xf3` served the production bundle on loopback. Both versions
carry the sandbox's `d21639b9` build stamp. The corrected version includes
the CSS from `af11174a`. The [test](../../../../tests/m6-onboarding/portrait-guide.pw.ts)
uses real taps and the lunar clock to hold each capture, with the same
[projected display](../../../../tests/m6-onboarding/cockpit.ts) and
[alpha count](../../../../tests/m6-onboarding/view.ts) as the lesson tests.
Both engines used emulated touch, software WebGL2, Low detail, DPR 1,
standard colours, 14 px base text and the initial sound choice.

The retained Chromium frames have matching transparent masks. The sound
menu is an expanded control and was checked separately.

| Flight | Original | Corrected |
| --- | --- | --- |
| Climb at 100%, tick 104 | [Flight](before/climb.png) · [Mask](before/climb-mask.png) | [Flight](after/climb.png) · [Mask](after/climb-mask.png) |
| Moon coast at 0%, tick 88 | [Flight](before/moon.png) · [Mask](before/moon-mask.png) | [Flight](after/moon.png) · [Mask](after/moon-mask.png) |
| Sound during climb | [Before](before/sound.png) | [After](after/sound.png) |

Chromium counts use all pixels with nonzero alpha. The first pair of
columns counts those on the projected instrument face. The last pair
counts the full HUD, including sound.

| Flight | Size | Covered before | Covered after | HUD before | HUD after |
| --- | --- | ---: | ---: | ---: | ---: |
| Climb | 320 × 480 | 323 | 0 | 21,297 | 20,367 |
| Descend | 320 × 480 | 323 | 0 | 21,076 | 20,174 |
| Moon coast | 390 × 480 | 1,189 | 0 | 32,796 | 25,785 |
| Moon coast | 412 × 492 | 708 | 0 | 33,106 | 25,759 |
| Manual coast | 390 × 480 | 1,525 | 0 | 31,791 | 24,534 |
| Manual coast | 412 × 492 | 1,012 | 0 | 32,130 | 24,570 |

## Checks

The bundle, typecheck, scoped formatting and lint passed. All eight
Playwright cases failed against the original CSS and passed with the
change, four each in Chromium and WebKit. All 12 original closed views
covered instrument pixels and all eight coast frames exceeded 15% HUD
coverage. All four steering cases also failed the Fly silent hit check.

All 14 revised frames had zero instrument pixels covered. The highest
HUD coverage was 22,472 of 153,600 pixels (14.63%) in Chromium during
the climb at tick 1,104 with an impact warning. The tests check 44 px
targets, tap Disengage or Abort and confirm guidance closes. Supplemental
checks included slowing the coast, opening sound, using Scan, and
continuing through the climb and descent. The highest of those measured
frames reached 14.66% at tick 1,108. The coast probes preceded the final
steering-only adjustments.

```sh
pnpm run bundle
pnpm run typecheck
pnpm exec prettier --check src/ui/compact.css tests/m6-onboarding/portrait-guide.pw.ts
pnpm exec eslint --max-warnings 0 tests/m6-onboarding/portrait-guide.pw.ts
pnpm exec playwright test -c tests/m6-onboarding/playwright.config.ts portrait-guide.pw.ts
```

Native mobile devices, safe-area insets and enlarged text remain
unverified. The open Controls tray and independent review belong to the lead.
The ten image files matched the Boat Git object IDs. The sandbox was
deleted and returned 404 on verification at 14:13 UTC.
