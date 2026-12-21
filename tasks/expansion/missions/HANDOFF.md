# Flight assignments and return surveys

Open **Flights → Missions**. The [flight guides](../../../README.md#flight-guides)
include starter jobs, a stock flight from Earth to the lunar surface and
the trip back to Far Lantern. See the [task card](../missions.md) for the
contracts and allocation, [interfaces](../../../INTERFACES.md#missions-rank-and-return-surveys)
for the save migration and [review log](../../../reviews/LOG.md) for the
independent Opus checks.

## Integrated journeys

- [Orbit and filing](../../../tests/e2e/mission-flight.spec.ts) earns
  Surveyor through First light, then saves one bearing. Restore on a
  phone, accelerate the coast, take another reading and file once.
  The second report earns Navigator. Discovery income stays at four
  data and two resources. The Chrome run drops the first office download.
  Chromium uses a test pilot, a local save service and a separate context
  for cloud restore. Other browsers use guest storage.
- [Returning home](../../../tests/e2e/return-flight.spec.ts) renames
  Earth to Blue Lantern, jumps to another star, takes Return signal,
  cancels one jump review and pays for the return. The pilot can
  target Blue Lantern, scan despite uncollected dust, file and reload.
  [Unknown](../../../tests/e2e/unknown-flight.spec.ts) earns a report
  in seed 42, checks that the original Sol save remains at Cadet and
  recovers the distant world's report and rank.
- [On foot](../../../tests/e2e/field-flight.spec.ts) checks a ground
  sample and active assignment across a saved walk. The navigator
  shows the approach distance, then the collection instruction.
  [In port](../../../tests/e2e/port-flight.spec.ts)
  restores Sea trials at a berth on a phone. Leaving with a Relay earns
  the report. Departing with Standard keeps the second step open.
  The pilot can abort, move clear on the jets and return to the flight
  at 1×. [Departure controls](clear/HANDOFF.md) cover the smaller layouts.
- [Lunar flights](../../../tests/landingJourney.test.ts) takes Ground
  truth from low orbit through landing, two samples, launch and a
  safe orbit. A paid transfer to Far Lantern, docking, refuelling and
  a manoeuvre past the arrays allow another landing. Second camp
  counts the third sample and a return to orbit. Nine merit and both
  reports survive compression, streamed transfer and authorization.
- A second simulation starts from the actual Sol opening. It completes
  Sea trials, makes a new capture at Meridian for Station to station,
  transfers to the Moon on the stock engine, docks and services there.
  A 104 km orbit sets up a sample pickup and return to the station.
  The test verifies both station logs, the sample and 13 merit after
  the same cloud codec round trip. The ship coasts while the autopilot
  plans. The test uses a repeatable planning clock to arrive over uneven
  ground, moves east under power and stops above a clear site. This
  flight reached the second berth at Far Lantern with about 865 kg left.
  Fuel use varies with orbit, timing and the chosen controls.
- [Interstellar flight](../../../tests/stationPayload.test.ts) prices
  and commits two jumps with earned rank and a Relay. The long way home
  follows an original discovery, collection and reading back at the
  original world. A second survey never duplicates the discovery.
- The same test suite starts an Earth practice landing with a ten-second
  hover, settles and walks to two sites. The pilot launches, waits ten
  seconds, selects Level and sets full throttle. The coast above 120 km
  has a periapsis inside Earth. Both samples survive validation, but
  flight alone has yet to earn the third proof. Two charged jumps via
  Ran return the pilot to a bound Earth orbit for four merit. The pilot
  finds Sol from the active mission even without a scan. In this case
  the Returns list stays empty. A separate browser case checks the link
  and verifies that opening Galaxy leaves the jump unconfirmed.
- The [mission office](office/HANDOFF.md), [briefings](brief/HANDOFF.md),
  [insignia](art/HANDOFF.md), [skiff](skiff/HANDOFF.md) and
  [route lookup](routes/HANDOFF.md) have separate focused tests.
  [Tracker](track/HANDOFF.md), [rank benefits](ranks/HANDOFF.md),
  [archive](wire/HANDOFF.md) and [history checks](proof/HANDOFF.md)
  cover committed evidence and legacy records.

## Evidence and limits

Chrome, Chromium and WebKit completed the five browser journeys on
Boat. Focused touch and layout checks used emulated viewports and
software graphics. Local captures under `artifacts/expansion` include
`missions/live`, `stations/live`, `field/live` and `missions/home`.
The two new homepage images come from the game. See
[credits](../../../CREDITS.md) for their sources.

The pilot can take one assignment at a time. Credit is once per kind
and anchor within a flight. A v7 ledger holds 1,024 rows including the
active mission. Rank never unlocks a drive or guarantees an affordable
transfer. Air, unsuitable terrain, low reserves and orbital geometry can
still prevent landing or return. Save before descent. The guided
Earth Return has its own clock and does not earn flight reports.
No hardware results for a native Apple device are inferred from these tests.
