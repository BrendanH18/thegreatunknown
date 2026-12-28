# G140 · Landing reserve

On `5f929e2b` a Moon hover at 3,500 m with 300 kg first warned at
166 kg on pause and 126 kg live. In the same Sandbox, selecting
Approach at the first half-second reading, waiting for the 8 m hover
and choosing Settle −0.5 used 225 kg. Holding 100 kg on Manual after
three seconds of Rate zero lost the warning at +0.083 m/s with 58 kg
left. The ship got lighter on fixed trim and kept rising until dry.

[The deck estimate](../../../../src/ui/landingRisk.ts) in `ce24c395`
checks bound returns from 40 m to 5 km on airless worlds. It includes
the speed gained on the way back from a rise. An outbound escape
and an orbit missing the pads are exempt. Local Approach uses a
limited braking acceleration and eases into hover. The estimate
includes this slowdown, drift and 16 seconds for Settle from 8 m.
Allow another 15 seconds to switch modes, and warn earlier if holding
the selected Rate would cost more than the tank has left.

In a fuel caution, `canTryApproach` checks for room to brake, a clear
site, low drift and tilt, and five seconds of spare hover beyond
the estimated descent. The lead owns the panel text and its browser
checks. Urgent manual braking takes priority. Controls, costs and
the closed deck are unchanged.

## Checks on Boat bx_aqd6bjya

The temporary flight probe used seed 1, Sandbox, level 3 engine,
an automatic site, the real journey at 60 Hz and half-second readings.
Wait five seconds after the first live fuel caution. Select Approach
and then Settle −0.5 once the pilot reports hover. For trim, first
fly Rate zero for three seconds. All seven reached stable support.

| Body | Gap in m | Start in kg | Mode | First warning in kg | Landed in kg |
| --- | ---: | ---: | --- | ---: | ---: |
| Moon | 3500 | 300 | Rate 0 | 254 | 21.7 |
| Moon | 3500 | 600 | Rate −10 | 600 | 365.4 |
| Moon | 1500 | 500 | Rate −3 | 500 | 320.2 |
| Mercury | 3500 | 700 | Rate −10 | 700 | 235.8 |
| Moon | 3500 | 300 | Level | 254 | 21.6 |
| Moon | 1000 | 200 | Manual | 176 | 21.5 |
| Mercury | 3500 | 500 | Level | 483 | 22.1 |

Leaving the last three on trim and repeating the 100 kg case kept
the caution until depletion. The 100 kg case offered no Approach.
All 142 Vitest cases across nine files passed, including the eleven
G141 tests from `ff8ba7f7`. The [panel tests](../../../../tests/panelDescent.test.ts)
cover an outward escape, fuel on a bound climb and an urgent fall.
All ten passed again after tightening the gap check. The eleven G141
tests passed again with the added recommendation checks in `a18ba33b`.
The project typecheck, scoped ESLint and Prettier passed. The assigned
sandbox returned 404 after deletion.

This is an estimate at current gravity and mass. It cannot guarantee
future terrain, steering or pilot timing. Outside the local pilot's
drift or thrust range the live fuel check uses an ideal stop. No
browser, live service, device test or independent review in this task.
