# Station flight and ship fittings

## How to fly

In a new Sol Campaign use **Flights → Space stations** to meet Meridian.
Practice the last 160 m in **Manual** with **Align** and **Brake**, or
use **Guided approach** and **Pace**. Both use the flight model’s jets.
Choose **Capture** when ready. Try the four finishes and two optional
instruments, service the ship and save while captured. Load the flight,
check the berth and fittings, then depart. Close the station controls
to resume free flight. The [flight guide](../../../README.md) gives the
controls and the four additional station locations.

## Integration checks

- `bx_qffvtbs5` ran the actual flight in Chromium, stable Chrome and
  WebKit. All three completed the journey at `8a11a25c`. Chromium used
  a synthetic identity and an isolated save service, including a cloud
  restore into a separate browser context. It paused and resumed with
  gamepad Start. Chrome interrupted the station tools download on
  reload and succeeded on retry. Chrome and WebKit used guest storage.
  Each test refitted twice and opened the berth on a 390 × 844 touch
  screen, turned to 844 × 390, departed and backed away. Screenshots
  are in `artifacts/expansion/stations/live`.
- `bx_du99va92` ran 2,415 passing tests in 256 files with PostgreSQL,
  the Earth detail data and the correction sweep. Production build,
  type checks, lint, formatting, packaged notices and HTTPS passed.
  The largest cold delivery was 3,603,978 wire bytes over five browser
  checks. Both Chromium and WebKit passed all 17 landing and walking
  control cases and eight station cases. The separate station suite
  also passed in Firefox.
- The flight tests cover a real surface launch and climb to orbit,
  a quoted transfer to Far Lantern, close approach, refuelling, fitting,
  saving, movement while docked, departure and recapture. The jump test
  checks that equipment and port history survive the system change.
  The landing record tests retain a v5 walker and samples through the
  v6 migration. The controller tests exercise the manual Earth run.
- [Independent reviews](../../../reviews/LOG.md#orbital-stations--op-1-to-op-5--21-december-2026)
  cover the migration, flight physics, controls, rendering and lifecycle.
  OP-6 verified the corrected rear approach and clean release.

## Scope and limits

The five stations are in Sol. The pressurised interior is represented
by the fitting and service panel. The ship moves with the rotating
collar while captured. Free repairs, speed matching, guidance and the
safety fender are assists. A pass at high warp does not model a collision.
Two-body transfer estimates assume instantaneous burns and skip the
coast. A quote can be refused if no safe, affordable solution is found.
A ship with too little braking distance can still hit the fender.
The payloads are alternatives and do not unlock a drive or buy upgrades.
The browser checks used software graphics and emulated phone viewports.
There is no new native Apple hardware measurement.

## Railway Dev

Release `7b369f2c` served `b7ba2db7` on both the game and the device
test route. Private object write, read and removal passed. In a live
Chrome flight on the isolated site, a guest docked, refitted, saved,
restored on a phone viewport after an interrupted controls download,
departed and backed away. This took 31 seconds. The captures are
`artifacts/expansion/stations/live/dev-*.png`.
