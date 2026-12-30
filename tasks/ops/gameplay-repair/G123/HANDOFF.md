# G123 · Pause during the first flight

With Controls closed, a tap 5 px inside the bottom of Pause at 375 × 553
stopped the Moon transfer in Chromium and WebKit. WebKit also aborted a
custom coast there. The centre still paused the flight in my runs. Warp
also crossed the navigation buttons at 320 × 480. In the
390 × 664 cockpit, the lesson covered 3,900 pixels on the physical display.
During lunar descent, [Disengage covered the speaker](before/sound.png).

The [portrait layout](../../../../src/ui/compact.css) now shares the burn
panel's space below navigation with active lesson coasts and steering.
The lesson sits above the ship in chase and below the sight in cockpit.
The [sound controls](../../../../src/ui/flightSpace.css) use the existing
space beside the sight. No change to simulation, commands or lesson credit.

## Recheck

* From a fresh guest at `/play`, choose Start tutorial → Maps → Autopilot
  → Moon → Engage. Leave the lesson active. Switch views, tap Pause and
  Resume, lower and restore warp, open sound, then Disengage. Repeat
  through Maps → Orbit with a 20 m/s prograde burn at T+2,700 s and Abort.
  The [regression](../../../../tests/m6-onboarding/lesson-active.pw.ts)
  checks 320 × 480, 375 × 553 and 390 × 664, including 44 px targets,
  centre and corner hits, physical display masks and actual touch input.
* For the longer playthrough, stay aboard through the warning and lunar
  capture. The stock ship needs fuel for descent and return. In Flights →
  Space stations, transfer to Far Lantern, use Guided approach, Capture,
  Service ship, Depart and Move clear. Close station. In Autopilot, change
  altitude to 104 km, let the manoeuvre finish and engage Descend and hover.
  Check sound during steering, then tap Disengage.

## Evidence

Boat `bx_q5mvk4f3`, production bundles on loopback, emulated touch, software
WebGL2, Low, DPR 1, standard palette, 14 px base text and initial sound
choice. The provided bundle was stamped `362af020`. The revised build used
`37abc582` with the G123 CSS. The lunar clock held each live frame and its
[transparent mask](../../../../tests/m6-onboarding/view.ts) at the same tick.
Counts include every nonzero-alpha HUD pixel. The last column counts those
on the instrument face. Frames are Chromium except the WebKit warning.

| View | Flight and mask | Tick | HUD | On display |
| --- | --- | ---: | ---: | ---: |
| Chase 375 × 553 | [Before](before/pause.png) · [Mask](before/pause-mask.png) | 112 | 52,561 | — |
| Chase 375 × 553 | [After](after/pause.png) · [Mask](after/pause-mask.png) | 80 | 22,871 | — |
| Cockpit 390 × 664 | [Before](before/display.png) · [Mask](before/display-mask.png) | 128 | 40,498 | 3,900 |
| Cockpit 390 × 664 | [After](after/display.png) · [Mask](after/display-mask.png) | 104 | 27,433 | 0 |
| Cockpit 320 × 480 | [Lunar approach](after/warning.png) · [Mask](after/warning-mask.png) | 20,344 | 22,967 | 0 |
| Chase 320 × 480 | [Steering](after/sound.png) · [Mask](after/sound-mask.png) | 45,760 | 21,601 | — |

The steering comparison used the original stylesheet at the same point
of descent in a separate run. The [expanded choice](after/choices.png)
was checked separately. ImageMagick confirmed all six retained mask counts.

Both browsers completed the longer playthrough on the revised bundle.
The 36 frames covered alignment, the inbound warning and descent steering
in both views at all three sizes. None covered the projected display.
The largest HUD was the WebKit impact warning at 14.95%.

All four new cases passed across Chromium and WebKit. The 26 regression
frames stayed below 15% with zero instrument overlap. Of 24 neighbouring
cases, 23 passed on the first run. WebKit MiniBrowser crashed creating a
context for the offered-lesson Moon departure. That case passed by itself
on the same bundle. The bundle, typecheck, scoped ESLint and Prettier passed.
Native devices, display cutouts and larger text remain unverified.
