# G04 · Steering and keyboard recovery

> **Later changes**
> The burn frame shows the old Target label for guided steering.
> [Heading holds under guidance](../lead/choose-hold.png) now explains
> takeover and leaves all manual choices unselected.

Controls adds Stop rotation and a Holds menu with Manual, Damp, Prograde,
Retrograde and Face target. The landing deck keeps its own assists. Frame
releases held axes and keeps the tray open. Recenter still preserves held
input. Escape dismisses the menu first, then the tray to the flight canvas.

On a standard pad, squeeze the left trigger to damp, click the left stick
for manual or the right stick to face the target. D-pad left selects
retrograde and right selects prograde. Settings lists all five bindings.
The flight commands use the existing pilot and fuel model.

## Replay

Boat Chromium, software WebGL2, low preset at 0.5 scale, DPR 1, emulated
touch. Open `/play?mode=sol` in chase, fly silent and open Controls.

* [390 × 844](touch.png) after Pitch ↑, release and Stop rotation. A
  browser checkpoint recorded 0.1292 rad/s in Manual. Damp reached zero
  and used 0.527 kg more fuel.
* Use Recenter and Frame, then open [Holds at 480 × 320](holds.png).
  Choose Prograde and Recenter for the [1280 × 800 view](desktop.png).
  Escape then Space reached 100% thrust. Release returned it to zero.
* [390 × 320 countdown](burn.png) with sound expanded. Use a 24 m/s
  prograde node at 65 s. The replay held the animation clock for inspection.

The standard pad was simulated with the browser Gamepad API. No physical
controller or native phone was tested. No changes to saves or shared types.

## Checks

Build, scoped ESLint and Prettier passed. All 54 unit tests for controls,
pads, flight actions and the pilot passed. Across Chromium and WebKit,
66 browser checks passed in the control tray, compact flight, landing
controls, gamepad and two target view suites. Two safe-area cases require
Chromium. WebKit exited once during context creation. A fresh run of the
three layout suites passed all 28 applicable checks after the sound fix.
