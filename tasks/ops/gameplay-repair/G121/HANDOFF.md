# G121 · Open Controls during a short landscape burn

At 568 × 320 the armed coast's status box extended 14 px into the
view button. The words fit, and the button remained tappable. The
larger visual problem was Lift covering the artificial horizon. Compare
the [original coast](before.png) and [corrected coast](coast.png) in
WebKit. The status now ends 6 px before the view button and the Lift
pair starts below the horizon, even after the pilot aborts.

In `e9854863`, [flightSpace.css](../../../../src/ui/flightSpace.css)
reserves the flight tools' width beside the status and offsets both Lift
keys together on short cockpit views. The offset depends on available
height, independently of the burn. The landing deck keeps its own controls.

## Reproduce

1. Launch `/play?mode=unknown&galaxy=42`, switch to cockpit and choose
   **Maps → Orbit**. Set the delay to 2,700 s and prograde to 20 m/s.
2. Add the burn, coast and execute. Open **Controls**. Check the
   phase, ignition and warp, then the four readings during
   [alignment at 640 × 360](alignment.png) and [firing at 568 × 320](firing.png).
3. Open [Heading holds](holds.png), then Cancel. Tap **Abort burn**,
   check that guidance closes, choose Prograde and tap Stop rotation.
   For the [480 × 320 automatic burn](automatic.png), use **Maps →
   Autopilot → Change altitude → Engage** and tap Disengage on the coast.

The [regression](../../../../tests/e2e/compact-flight.spec.ts) flies
the distant coast at 568 × 320, checks all 16 tray buttons, hit areas and
overlaps, compares Lift with the projected instrument face, aborts and
checks that Lift stays put.

## Verification

Temporary playthroughs extended the cockpit journey in
[lesson-view.pw.ts](../../../../tests/m6-onboarding/lesson-view.pw.ts)
with **Controls** open. They used the test clock to stop at the coast,
alignment and, for the distant manual burn, ignition. At each stage
they checked the 16 key positions against the first stage, the phase,
the view button, all visible control corners and the 44 px minimum.
At 568 × 320 they also opened sound options, cancelled Heading holds
and checked the log after Abort. A first probe read the log after
Prograde and Damp had replaced the abort message. The repeat read it
immediately after Abort, then verified both changes of hold.

All six journeys passed in the repeat. Chromium and WebKit each flew
the distant burn, the same plan with Earth's invitation unanswered and
the distant Autopilot flight. All 120 layout samples passed at
471 × 320, 480 × 320, 568 × 320, 640 × 360, 844 × 390 and 600 × 480.
All 14 compact-flight tests passed across both engines, along with
the production bundle, TypeScript checks, scoped ESLint and Prettier.
The six captured files match their Boat originals by Git blob ID.

Boat `bx_44332wjg` ran the local production bundle at `d21639b9`
with the G121 changes. Captures use emulated touch, software WebGL2,
Low detail and half render scale. The paired coast captures are from
Linux WebKit and the other captures are from Chromium. No native device
or display cutout was tested. On short screens the open tray can still
cover the right side of the physical display. The HUD repeats the fuel,
heat and throttle readings. Long Autopilot titles still elide before
the phase. Deleted the sandbox at 14:18 UTC on 28 December. The
follow-up lookup returned 404.
