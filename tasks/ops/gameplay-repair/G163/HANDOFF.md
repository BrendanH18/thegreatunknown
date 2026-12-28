# G163 · Survey course after a small moon launch

28 December 2026 UTC · Boat `bx_mkfzt83g` · controller base `091365c1`

[The estimate](../../../../src/physics/bearingPlan.ts) returns a fresh,
absolute-time burn. The mission owns the second-reading and assisted
ascent checks. `bearingSite` screens launch geometry before departure.
`bearingPlan` checks the actual rising coast, terrain, time for pointing,
the stock engine fuel estimate plus 5 kg for turning, and the apsides after
the rounded impulse. The ordinary chart and burn executor still own the
preview and the actual flight.

For a slow climb the turn is near the high point. For a fast climb,
including Rate +3 on Deimos, the ship brakes on the way up. The draft
aims toward the equator. Allowing a slightly later turn on a slow climb
and raising the opposite apsis on a low arc gave more room for tides
on Mimas. An earlier circular estimate left periapsis below the terrain
bound by the second scan at Up 40, 50 and 60 m/s there.

## Controller flights

Used the G159 suite from `1e44a6aa` on Boat with the local draft examples
replaced by the import. Seed 1, longitude 0°, 18,000 kg on support, first
bearing, restore, plan, execute, 100× coast to 46°, 1× Scan, file and restore.
All four retained both readings and 5 merit. The table shows seconds after
opening the chart, components in m/s, and periapsis height above mean
radius at the second scan. Radial was zero.

| Launch | T+ | Prograde | Normal | Pe height |
| --- | ---: | ---: | ---: | ---: |
| Enceladus 30° S | 1164 | 0 | +153.04 | 52,896 m |
| Miranda 15° S | 2038 | 0 | −114.74 | 79,334 m |
| Mimas equator | 434 | 0 | +112.57 | 3,436 m |
| Deimos 15° N | 296 | −2.38 | −3.73 | 776 m |

Extra controller probes with the revised estimates reached the second
scan above the terrain bound with apoapsis inside the sphere of influence.

- On Mimas, Cut at Up 27, 28, 29, 30, 32, 35, 40, 50, 60 or 62 m/s.
  This samples about 0.3 s early to 3 s late at full throttle. Up 60
  worked even with a 60 s pause in the pilot's actions after scanning.
  Cuts at 20 and 25 reached 3 km Pad gap but the estimate withheld a
  draft because the low point had too little margin.
- Enceladus and Miranda worked at Up 100, 110 and 125 m/s. On Deimos
  the pilot cut at 89 m Pad gap from Rate +3 and opened the chart
  immediately or 30, 60 or 180 s after the first reading.

After filing and restoring, a separate controller run coasted at 100×
for one more orbital period measured at restore. All four launches in
the table and Mimas at Up 40 and 60 m/s retained the same primary and
full integrity. The nominal Mimas flight ended 4,561 m above mean radius.

## Limits and verification

A short survey arc is the objective. Tides can change the orbit after
the reading. Synthetic high-latitude departures on Mimas included
impacts within a revolution despite reaching the second bearing.
When the room above relief is less than one-third of the radius the
site check limits the suggestion to 30° either side of the equator.
All drafts require a predicted periapsis margin of 2% of radius above
relief. These are conservative estimates. Arbitrary sites, epochs and
extended coasts are unverified.

The [physics tests](../../../../src/physics/bearingPlan.test.ts) apply the
chart impulse to numerical coasts from recorded Mimas and Deimos flight
states, using a solid relief envelope for a revolution. They also cover
refusal and site checks. All 38 tests passed across that file, the Kepler
tests and the scratch G159 suite. All three TypeScript checks, ESLint with
zero warnings and Prettier passed. The two TypeScript blobs matched the
tested copies. No UI or browser testing in this task.
