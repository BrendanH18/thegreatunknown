# G127 · Clear the station before lowering orbit

At `e09ba353`, the [104 km quote](../lead/landing/lower.png) allowed a
departure from the Moon's opening orbit straight back into Far Lantern.
The [station fender](../lead/landing/contact.png) stopped the burn with
17,725 kg left in the tank.

The [new quote](chromium-blocked.png) keeps the legs and the 686 of
6,729 m/s estimate visible. Both Engage and Enter wait for clearance.
Choose Return to flight → Flights → Space stations → Move clear. Tap Pace
twice for 16× if desired. Wait for “Clear of arrays”, close the station,
then reopen Autopilot and choose 104 km again. The [new departure](chromium-clear.png)
allows Engage with 6,719 m/s available after the jets have fired.

## Scope

The dialog checks a ready Change altitude quote below the current
periapsis. It uses the rotating collar reading and scheduled first burn.
Within local piloting range, only a close, nearly co-moving ship in
front of the port can be stopped. The estimated burn must cover the
gap by cutoff even allowing for relative motion. The gap must be
within 160 m and the offset plus drift within half the fender radius.
For [smaller burns](chromium-caution.png) or a pass near the edge, the
pilot decides. A climb, a later burn after a coast, a distant station
or a ship clear of the lane gets no station warning.

This short-range estimate assumes a straight retrograde burn. It
doesn't predict future encounters. The solver, pilot, fender, fuel
charges and public interfaces are unchanged.

## Checks on Boat

Started at `e09ba353` on `bx_mupr8pxv` and rebuilt the bundle before
browser checks. The flight used `/play?seed=42&body=moon` → Open map →
Autopilot → Change altitude. The [touch test](../../../../tests/e2e/autopilot-station.spec.ts)
checks Enter, a 4,300 km caution, a 5,000 km climb and the 104 km retry
through Move clear and into burn guidance. Compare the
[WebKit warning](webkit-blocked.png) at 390 × 844 with Chromium above.
The [short phone](chromium-320.png) and [desktop](chromium-1366.png)
also kept the instruction and Engage fully visible.

Both Chromium and WebKit passed the 390 × 844 touch test. All 115 tests
in the Autopilot programs, jump reserve, port physics and port control
suites passed, along with typecheck, scoped ESLint and Prettier. The
bundle completed with the large chunk warning. Staged source, tests
and captures matched the Boat files by Git blob ID. Boat returned 404
after deletion at 16:00 UTC on 28 December.

Captures use software graphics, Low at 0.5 scale. Chromium reported WebGL2
in the viewport checks. These are emulated layouts. Full descent, native
devices and independent review remain separate checks.
