# G94 · Braking time on atmospheric entry

OP33's two Mars entries reproduced on Boat `bx_z7pzxy6f` at `36f2aca2`,
with the same game source as `001b545f`. The guide reported the atmosphere
before checking periapsis. The closed-deck warning waited for the last
5 km. In both flights the ship hit the surface even with immediate full
thrust on the first alert.

## Reproduction and recovery

The [journey tests](../../../../tests/atmosphericDescent.test.ts) start a
seed 1 Sandbox flight in a circular equatorial Mars orbit heading east.
Hold Retrograde for 30 seconds, use full throttle until the inertial
tangential speed falls below 230 m/s, then release it. Keep Retrograde,
or switch to Level with 3% trim. Leave the deck closed. Wait three
simulation seconds after the first impact alert and apply full thrust.
The tests check the warning throughout the delay and continue to the
first reversal of the descent. No pose, velocity or fuel edits are used.

| Start and hold | Original alert | Original impact speed down with immediate thrust | Alert with G94 | Gap on reversal after the 3 s delay |
| --- | --- | --- | --- | --- |
| 60 km Retrograde | 4,999 m at 460 m/s down | 239 m/s | 10,897 m at 421 m/s down | 3,518 m |
| 104 km Retrograde | 4,999 m at 706 m/s down | 563 m/s | 21,085 m at 647 m/s down | 6,637 m |
| 104 km Level | Unmeasured | Unmeasured | 18,395 m at 606 m/s down | 6,077 m |

The original impact figures use the last sample before loss. The alert
gaps use the instruments' terrain reading when active, otherwise measured
clearance or reference altitude less 8 m for the pads.

## How the warning works

In `c30c5592`, the [risk estimate](../../../../src/ui/landingRisk.ts)
extends the [closed-deck priority check](../../../../src/ui/index.ts)
above 5 km inside a solid world's atmosphere. The ship must be descending
and its coasting periapsis must reach the local pad radius. Both paths use
inertial tangential speed, current mass, thrust direction and delivered
throttle. The ten-second reaction and full upright braking estimate from
[G88](../G88/HANDOFF.md) must consume the available clearance.

A full tank on Earth leaves little surplus thrust. Extrapolating that mass
indefinitely can flag a slow drift many kilometres up. Above 5 km, limit
the warning to one minute of travel at current downward speed plus the
distance to stop at full thrust without gravity. A minute alone warned too
late in an additional full-tank fall from 180 km. With the braking term,
upright falls from 60, 104, 129, 180 and 240 km all slowed to below 1 m/s
with clearance after a three-second delay. These extra probes set initial
velocity and maintained attitude directly.

## Checks and limits

- All 124 Vitest cases across atmosphericDescent, landingRisk, landingJourney,
  actions and guide passed. Project typecheck and scoped ESLint and Prettier passed.
  The tested files matched the local Git blobs.
- OP33's diagnostic HUD copy, updated for the new range check, reproduced
  both original crashes and the corrected Retrograde alerts. Separate probes
  at 15 km over Mars checked pause, resume, the open deck, Scan and refused
  warp with and without Level. The initial Earth practice probe lacked a
  coast fetch in Node. It ran again with the checked-in coast file as in
  the landing journey suite. Diagnostic scripts stayed out of the commit.
- The estimate ranks messages only. Air resistance, changing mass, steering,
  terrain ahead and future fuel exhaustion can change the actual margin.
  Reversing a fall still leaves the pilot responsible for drift and touchdown.
  The open deck, flight physics, approach controller and warning wording are
  outside this change. The lead owns combined browser checks and independent
  review with G95. No browser, live account or native device was used here.

Boat confirmed removal of the assigned sandbox after log retrieval.
