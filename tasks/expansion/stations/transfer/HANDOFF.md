# Transfer · 21 December 2026

Implementation `917b9bee` on `706bfe56` supplies the [planner](../../../../src/physics/meeting.ts)
and [15 focused tests](../../../../src/physics/meeting.test.ts). The tests
use the Orbit row's `makePort` and `readDock` from `f47a6644`.

## Integration

Call `planMeeting(system, port, ship, time, engineLevel)` on request, with
the real Sol primary and its port. The quote only reads the flight. Freeze
ticks and recompute before accepting. The lead owns conflict checks,
confirmation, the single debit, clock advance and navigation refresh.

- `departure` is the current TDB epoch. `arrival` includes any initial coast
  to the first burn, then the coast to the second. `periapsis` is the
  minimum centre radius in metres along the flown segments.
- Apply the returned position and velocity at arrival. The wait point is
  160 m along positive port Z. Its velocity includes spin crossed with that
  offset. The pilot still has to align and fly in. Inside 1 km the planner
  directs the pilot to the approach controls.
- Debit the unrounded `fuel` in kg and refresh the pilot. The price uses
  actual wet mass and engine exhaust for the sum of the two impulses.
  A near miss can cost less than 1 kg. The usual 25 m/s approach reserve
  must remain in the tank and is excluded from the debit.

## Safety and limits

The solver checks bound orbits, atmospheric and terrain clearance, the
primary's sphere of influence and the arrival orbit. A separate Kepler
propagation must reach the sampled waiting point. Both coasts check moving
moons and keep the ship centre outside a sphere enclosing the station's
55 m radius and 42 m depth plus 12 m for the ship. In a 20 km Earth miss
the cheaper one-period pass came within 25 m of the lip and was rejected.
Tests also place a moving satellite across each coast between clear endpoints.

Search covers immediate burns, launch windows, changes of orbital plane
and phasing with up to three extra revolutions. Local recoveries favour
affordable paths without extra revolutions. Search and clearance work are
bounded. A refusal can mean another departure time is needed. The assist
assumes instantaneous burns and two-body coasts, ignoring third-body tides,
finite thrust and turn times. Rings remain visual as in the autopilot.

## Boat evidence

On `bx_paxmq7v7` the five suites passed all 62 tests. Full typechecking
and targeted lint and formatting passed on the same files.

```sh
pnpm exec vitest run src/physics/meeting.test.ts src/physics/ports.test.ts src/physics/kepler.test.ts src/flight/sandboxOrbit.test.ts src/flight/journeyOrbit.test.ts
pnpm run typecheck
pnpm exec eslint src/physics/meeting*.ts --max-warnings=0
pnpm exec prettier --check src/physics/meeting*.ts
```

Four additional headless probes extended the seed 1 landing journey on
Boat. Each quoted twice from the actual launch state, applied the quote to
a copy and checked pilot delta-v, open-space admission and relative motion
with the real port instruments. Values below are rounded.

| Launch | Tank kg | Transfer kg | Left kg | Elapsed s |
| --- | ---: | ---: | ---: | ---: |
| Moon, descent from 104 km and return | 5,235 | 2,327 | 2,908 | 59,100 |
| Moon, restored surface flight | 10,050 | 3,710 | 6,340 | 19,685 |
| Moon, practice landing | 10,082 | 3,715 | 6,367 | 19,701 |
| Mars, practice landing | 3,457 | 2,853 | 604 | 55,855 |

The focused suite preserves launch states from the first two Moon probes
and the Mars probe. The integrated confirmation UI, live clock swap,
save, final jet approach and visual checks remain with the lead.
