# G170 · Keep the low-fuel warning through Zero rates

On `569d311a` the pilot asked for a hover, but Rate needed another
0.3 m to arrest Settle. Crossing 3.5 m removed the extra fuel allowance
and replaced the sidestep with a climb. The [deck](../../../../src/ui/landingRisk.ts)
in `c29d9365` now keeps that allowance over uneven ground and while
braking on a clear patch. It calls for **Rough · Zero rates** from
5.2 m during a low-fuel Settle. That leaves three seconds to react
before 3.5 m, with 0.2 m for the first reading and changes in clearance.

The deck keeps the 3.5 m minimum for interrupting Settle or combining
a traverse and descent. Once the pilot selects zero vertical speed, it
allows a slow sidestep down to 3.2 m in powered free flight. Below 3.5 m
it checks that the estimated stop stays above the 3 m gear handover. Rate damps
vertical speed at 1.5/s, so a 0.45 m/s fall takes about 0.3 m to stop.
The estimate assumes level terrain. The pilot chooses the direction.
No change to thrust, control targets, gear or contact limits.

## OP113 replay

Boat `bx_fpmsxukq`, Sandbox seed 1, Io at −15.787230748683214°,
−35.80138555727899°, 8 m, North +1 m/s and 53.6 s of hover. A temporary
adaptation of the OP109 pilot followed the ordinary deck and the fuel
warnings at 10 Hz with the real controller and gear at 60 Hz. Each tap
took 2.5 s unless indicated. The first Zero rates was at 2.5 s. The
normal Settle cue appeared at 8.1 s and the pilot tapped it at 10.6 s.

The old rough warning appeared at 17.7 s. After Zero rates at 20.2 s
the sidestep lasted only from 20.3 to 21.0 s. The pilot climbed at
23.5 s, ran dry and crashed. The new warning appeared at 17.3 s.
With the original tap timing the sidestep held through 3.486 m at
21.0 s and 3.398 m at 22.8 s. All three replays remained supported at
full integrity for another half second.

| Rough warning to tap | Zero rates | North +1 | Final Settle | Fuel at support |
| --- | ---: | ---: | ---: | ---: |
| 2.5 s | 19.8 s | 22.4 s | 41.8 s | 1.1 kg |
| 2.9 s, original timing | 20.2 s | 22.8 s | 42.2 s | 1.1 kg |
| 3 s | 20.3 s | 22.9 s | 42.3 s | 1.1 kg |

## Lower limits

In 21 flights that reached uneven ground below 3.5 m during Settle,
eight landed with the existing descent limit. Extending the stop cue
to 3.2 m lost two of those landings, and extending it to 3 m lost
four. Neither gained a landing. A site warning can still have a clear
actual footprint. Stopping that late left the pilot hovering below
the sidestep limit until burnout. Keep the hazard visible there.

## Paired flights

The scratch pilot cancelled a pending tap when its action changed.
It followed the fuel cues, with the ordinary stop, Settle and climb
steps added for the 8 m starts. The probe compared both versions on
the same flight and replayed the start separately when the cues
differed. Only sustained support at full integrity counted.

| Starts | Base | G170 |
| --- | ---: | ---: |
| OP109 run 2, two or three seconds per tap | 428/534 | 430/534 |
| 8 m, 53.6 s of hover, including six Io timing and direction cases | 113/134 | 115/134 |

Both sets kept all previous successes. Separate flights tried both signs
of East and North at 16 uneven sites on Mars, the Moon, Mercury and Io.
At 3.25 or 3.4 m, with 30 s of hover and 2.5 s per tap,
115/128 reached support. A rising slope or a second rough patch can
still use up the space needed to stop.

Starting in Settle from 6 m with 36 s of hover, the same change with
the old 5 m alert landed 57/128. The 5.2 m warning landed 110/128,
including 54/64 with three seconds per tap. It gained 54 and lost one
compared with that interim version. On the Moon at −6.806543°,
90.977729° the northward flight at 2.5 s per tap crossed two short
clear patches and ran dry. East, west and south landed with 3.1, 16.4
and 19.1 kg respectively. These are selected difficult starts and
fixed heading choices. The deck cannot predict the next clear patch.

## Checks

All three new [braking tests](../../../../tests/landingBraking.test.ts)
failed on the base. The seven suites below passed all 98 tests with the
change. Scoped ESLint, Prettier and Node TypeScript passed. The flight
probes did not exercise browsers or physical devices. The original 481
OP113 starts were unavailable. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot
node_modules/.bin/eslint src/ui/landingRisk.ts tests/landingBraking.test.ts --max-warnings 0
node_modules/.bin/prettier --check src/ui/landingRisk.ts tests/landingBraking.test.ts
node_modules/.bin/tsc -p tsconfig.node.json
```
