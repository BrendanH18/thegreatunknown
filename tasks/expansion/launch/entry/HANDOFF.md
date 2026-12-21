# LP-ENTRY · Flight readout and Orbit planner

Starting at `4b9b4c82`, the entry button uses the quiet layout in vacuum
at a displayed temperature of 300 K or less, with no hull or shield warning.
Its available width determines whether the readings share a line. Air,
residual heat above that reading, alerts and unavailable data keep the full
layout. Rates remains a pilot choice with warnings on both pages.

At 1280×768, entering 10 m/s prograde and bringing **Add burn** into view
previously scrolled 6 px off the status line. The editor now uses its
side-by-side velocity fields through 810 px high. Shorter phone editors
still scroll to reach the rest of the form.

## Boat evidence

On `bx_kf8sbf8x`, Vite production build, typecheck and scoped ESLint and
Prettier checks passed. All 33 entry, compact-flight and HUD cadence cases
passed in Chromium, Chrome and WebKit, including held input, keyboard,
touch, speech, real air and a damaged exit. The planner regression checks
the live text and controls together at 1280×800 and 1280×768. One WebKit
attempt reported Chart unavailable while the production assets were being
rebuilt. All 12 planner cases passed on repeat in Chromium and WebKit.

The original 480×320 powered cockpit covered 23,092 pixels against a
23,040 limit. Intermediate layouts still missed. The final short layout
covered 23,022. The M8 first survey passed at 480×320, 568×320 and 390×844.
Recheck after integrating the other HUD changes.

See `artifacts/launch/entry/final/` in the implementation checkout.
The flight images show Chromium software WebGL2 at DPR 1, High on desktop
and Low on emulated phones. The air, rates and vacuum-warning images
come from `tools/entry-instruments/` with the numerical flight source.
Use `?exit` and one step for the depleted shield after exit. Physical
Apple input and rendering remain unverified.
