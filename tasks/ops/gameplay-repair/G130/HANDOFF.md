# G130 · Refused landing commands over water

At a pad gap above 5 km, a refused request temporarily takes the
terrain warning's place on the [landing deck](../../../../src/ui/landing.ts).
The site still reads **Check site**. The deck shows the current terrain
again when the flight controller clears the refusal. The existing
five-second timer, guidance and flight physics are unchanged.

Impact forecasts, braking advice, empty fuel, gear warnings and local
hazards retain priority. On a short phone the controls now keep their
row before and after Auto opens. Selecting a command brings the
readings back into view if the pilot scrolled down to a mark. The
pilot can scroll again immediately.

## Isolated panel evidence

These are Chromium crops from the [panel fixture](../../../../tests/landing-deck/fixture.ts)
with a 400 km Earth reading and **Water or shoreline**. At 375 × 553
the original refusal started below the keys at y = 545. In `b24cad9c`
the explanation starts at y = 433.

| Approach on `13867033` | Approach on `b24cad9c` |
| --- | --- |
| ![Water hides the refusal](before.png) | ![Approach needs a pad gap of 5 km or less](panel/chromium-375-approach.png) |

At 320 × 480 the original Auto button extended to y = 493, past
the deck edge at y = 474. [Auto now fits](panel/chromium-320-initial.png)
at y = 425–469. [To orbit explains the required start](panel/chromium-320-ascent.png)
above the full row. [At 412 × 732](panel/chromium-412-approach.png)
both rows fit together.

## Checks on Boat `bx_s5q67mv8`

The three new [touch cases](../../../../tests/landing-deck/panel.pw.ts)
failed on the original Chromium panel. With a mark and a mission,
Auto was offscreen at 320 × 480, the explanation was missing at
375 × 553 and the Auto toggle was partly clipped after opening at
412 × 732. The tests use coordinate taps and verify the centre and
corners of each key, both reasons, the return to direct controls and
restoration of the terrain warning when the fixture clears the refusal.

All 78 panel cases passed in Chromium, WebKit and Firefox, including
the paused G129 forecast. All 116 Vitest cases passed across landingRefusal,
landingJourney, panelDescent, descentWarnings, landingRisk and guide.
Project typecheck, scoped ESLint, Prettier and Git whitespace checks
passed. Boat returned 404 after deletion.

The panel checks used emulated touch and source modules served by Vite.
The lead owns the complete Earth flight, repeated taps and independent review.
