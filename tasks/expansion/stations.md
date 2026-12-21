# Stations, rendezvous and refits

An Earth pilot should be able to spot a real vehicle, choose the marked
port, match motion, coast in, capture, fit equipment, save at the berth
and depart with the same ship. The station keeps moving between
encounters. Pilots can make the last approach by hand or ask for
assistance. Both approaches use the ship's jets and consume fuel.

## In orbit

Start with five permanent ports in Sol. Earth, the Moon, Mars, Jupiter
and Saturn have repeatable circular orbits anchored to the normal Earth
opening and the four Sandbox overlooks. Treat port orbit as a two-body
approximation, independent of the ship. Use a single port model for
camera, markings, flight instruments and contact. Give the five stations
individual names, silhouettes and markings. Retain the current start,
dawn, Earth Return, distant views and planetary lighting.

For close approaches show the port relative to the ship, distance,
closing speed, drift and alignment. Keep the docking collar clear and
frame the vehicle and runway lights on a phone. Manual approach,
braking and back-away remain available. A separate soft capture requires
position, orientation, spin and relative speed inside the limits. Give
specific feedback after an unsafe approach. Recovery should leave the
ship able to back away. Restrict capture to a live ship with a functioning hull on a
valid flight path. During capture the station owns motion. There is no
free time reversal or resource reset.

From farther away in the same primary's orbit, offer a quoted assisted
transfer if an affordable safe arc exists. Show time and fuel first.
Use a two-impulse orbital approximation to a waiting point clear of the
port. Charge the actual flight, require confirmation and recheck before
commit. A refusal leaves the previous flight intact. Fly the last leg
under normal ship power. Practice and new pilots can begin near the
station without this transfer.

## Aboard

Offer services and a visual fitting bay while berthed. Fit one payload
at a time and show how it changes flight or survey work. Differentiate
ship finishes and equipment through geometry, material and light. Keep
the chosen trim and equipment visible in space and on the ground.
Retain the existing engines, scanner, shield and drive upgrade ledger.
Make station service and rewards separate from Sandbox cheats.
Save on either side of the hatch. Preserve the station, fit, ledger,
field notes and conventional flight inventory across local and cloud
transfers. Reconstruct the station pose for the saved epoch and verify
the ship against it before the swap. An old save starts with a stock
ship and an empty docking log.

## Evidence

Exercise the normal opening, guided and manual approach, release after
an unsafe pass, service, outfit, save aboard, remote restore and
departure. Check insufficient fuel, late arrival, a second station,
return from the surface, loading an older flight, abandonment during
an import and activation on a small screen. Record actual play images
and a separate Opus verdict. Check simulation, static analysis, packaging
and public delivery on Boat. Publish through Railway Dev and main.

## Interfaces for the team

Use [the port contracts](../../src/core/contracts/ports.ts). All code
runs on Boat. The integration lead owns lifecycle, tick arbitration,
presentation, the flight action and menu entry, campaign events, save
creation, transfer between views, hosted tests and delivery. Each
builder supplies focused tests and a handoff in
`tasks/expansion/stations/<row>/HANDOFF.md`.

The reference point on a station is the collar lip. Use a circular
two-body orbit derived from the normal Earth start and the four
Sandbox overlooks including their epochs. The lip trails the starting
ship by 160 m along the orbit. In station coordinates +Z is prograde
and points out of the corridor, +Y radial out and +X completes the
right-handed frame. The receiving opening sits at the origin. Keep the
corridor clear toward +Z. At capture the ship centre is 8.4 m along
+Z, nose pointing toward the port. Use a roll-tolerant circular seal.
Account for station rotation in point velocities. Spin in the pose
is inertial. Ship angular velocity is in ship axes.

The flight exposes a station only within 30 km of a port in the
current primary. A pilot can start local guidance within 1 km. Close
control uses the ordinary pilot and accepted 60 Hz steps. The pilot
can choose several ticks per frame, with no increase to the physics
step. Give capture an explicit command, a soft envelope and clear
feedback. Port transfer is a separate quoted two-burn assist. Never
teleport during the final approach or advance time on refusal.

A tender offers fuel and repair only while captured. Fitting a single
payload trades one benefit for another. A spectrometer increases
sensor range and scanning speed by 50%. A relay cuts drive fuel and
cooldown by 20%. The four finishes are cosmetic. The stock finish
and standard payload retain the existing model and performance.

Save v6 adds a required `shipLog` to the v5 record. Keep the entire
voyage, journal and expedition unchanged. The empty log has no calls
or berth and an ivory finish with standard payload. Read v3 through
v5 as stock on load. Migrate only on save. Keep existing headers,
recovery, future-version protection, explicit cloud conflict handling
and deletion behavior. A berth requires the right world and epoch,
a supporting call, a live ship and no surface, walker or maneuver
nodes. Check the physical pose against the canonical moving port
before exchanging the running flight. Never accept an unknown station,
payload, finish, negative count, duplicate call or out-of-order epoch.

## Assignments

| Row      | Boat        | Work                                                                                                                 |
| -------- | ----------- | -------------------------------------------------------------------------------------------------------------------- |
| Lead     | bx_qffvtbs5 | Flight integration, station contact response, player commands, time, navigation, rendering hooks, QA and publication |
| Orbit    | bx_7yw79evg | Station trajectory, approach instruments, capture envelope and physical berth restore                                |
| Jets     | bx_vya67742 | Manual and assisted close maneuvering with the standard pilot                                                        |
| Transfer | bx_paxmq7v7 | Paid, preflighted two-impulse orbital rendezvous                                                                     |
| Archive  | bx_72ybrrf5 | v6 verification, migration, guest, cloud and Sandbox persistence                                                     |
| Yard     | bx_s23jgeve | Five illuminated station models and docking lights                                                                   |
| Skiff    | bx_7fews6vd | Ship livery and interchangeable visible payloads                                                                     |
| Deck     | bx_te9ryt59 | Docking, transfer, fitting and service controls for desktop, keyboard, touch and gamepad                             |
| Camera   | bx_q8jnk5r3 | Approach, capture and berth framing across screen sizes                                                              |
| Payload  | bx_zyxjwm45 | Scan and drive advantages, including matching quotes and debits                                                      |

All shared values and constructors are in `src/core/ports.ts`. Read a
port-relative speed in the rotating port frame, after subtracting
motion at the ship centre. Inward speed is positive closing. Tests for
individual components may supply analytical fixtures. Only the lead
wires the live systems. Stay within the named files plus associated
new modules, fixtures, tests and handoff.

- Orbit owns `src/physics/ports.ts`. Export `makePort: MakePort`,
  `readDock(ship, pose, out: DockReading): void`,
  `seatShip(ship: Ship, pose): void` and
  `verifyBerth(system: StarSystem, ship, time: number, log: ShipLog): void`.
  Use borrowed arguments except the outputs and seatShip's mutable
  ship. Throw on invalid restore. The captured state uses damp hold,
  zero input and no surface flag. Use a collar gap of −0.3 to 0.85 m,
  offset at most 0.65 m, closing −0.08 to 0.30 m/s, drift at most
  0.16 m/s, tilt at most 5° and relative spin at most 0.9°/s. The
  ship centre distance from the lip is range. Gap subtracts the
  collar offset from the axial centre coordinate. Roll about the
  axis can be matched on capture by the station.
- Jets owns `src/ship/dockPilot.ts`. Export
  `createDockPilot(): DockPilot`. Approach aims for a stable wait
  around 0.4 m gap. Retreat should back clear by at least 25 m.
  When plan returns an aim ray, the caller sets target hold. Otherwise
  use damp hold and apply the requested controls. Make it possible to
  line up without automatic translation. Test paid jet usage and
  convergence with createPilot, including the normal opening attitude.
- Transfer owns `src/physics/meeting.ts`. Export
  `planMeeting: PlanMeeting`. Use doubles. Arrival is a safe relative
  wait at +160 m along the outward axis with matching velocities,
  including rotation. Reject unsupported paths, keep quotes deterministic
  and validate an arrival orbit. Use the existing engine exhaust and
  current ship mass. Integrator pauses during a quote and recomputes it
  before spending fuel and advancing time.
- Archive owns the game archive, cloud acceptance, service size,
  Sandbox persistence and related unit tests. Do not edit live journey
  or flight files except serviceSize. Verify v6 shape and chronology
  separately from physical verification in the opening flight. Keep
  the shipping v5 bytes readable in all formats. Check legacy records
  with populated samples. Use `emptyShipLog()` from core. Keep older
  archive round-trips where the caller still supplies an older envelope.
- Yard owns `src/render/station.ts` and its models and materials.
  Export `createStation(scene: Scene)` returning a Subsystem with
  `update(session: Session, observer: Frame, sun: Readonly<Vec3>): void`.
  Use session.flight.station. Place the collar at local (0,0,0)
  and keep solid structures behind its lip. Use the flight primary
  for inertial translation. No new persistent lights affecting planets.
  Keep draw calls bounded and disappear completely outside the view.
- Skiff owns `src/render/vehicle.ts` and the finish and payload assets.
  Read `session.flight.outfit`. Preserve default visuals and function
  signatures and use the same exterior in landing mode. Keep all parts
  clear of jets, gear, collar, cockpit and astronaut. Coordinate with
  Camera on which flank best displays the fitted modules.
- Deck owns `src/ui/portPanel.ts`, its styles and input.
  Export `createPortPanel(root: HTMLElement, issue: (c: PortCommand) => void, focus: () => void): PortPanel`.
  Provide a non-modal overlay, native accessible controls and an actual
  fitting bay with explicit effects. Issue commands only on input.
  Select a mode and hold to translate. Restore zero axes on release,
  blur, hide or dispose. Keep the top 70 px clear. Reserve the right
  340 px on desktop or bottom 40% on portrait. Compact landscape may
  reserve the right 40%. Share exact geometry with Camera. The lead
  supplies the opening action, hides the normal flight tools while
  controlling a port and keeps access to Flights, pause and accounts.
- Camera owns `src/flight/portCamera.ts`. Export
  `createPortCamera(): Subsystem & { read(flight: Flight, aspect: number): CameraPose }`.
  Called only in chase with a selected station in local range or
  when berthed. Frame both hulls, lights and the port using the same
  presentation clock. Include a readable flank view for the fitting
  bay and avoid the Deck zone at phone and desktop sizes.
- Payload owns `src/game/index.ts`, `src/game/jump.ts` and relevant pure
  helpers. Use the Flight outfit, preserve existing journal arithmetic
  and stock behavior and share effect values with Deck. Check scanner
  range, progress and relay quote/debit parity. Leave passage swaps
  and scene integration to the lead.
