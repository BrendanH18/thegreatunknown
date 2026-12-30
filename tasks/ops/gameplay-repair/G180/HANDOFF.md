# G180 · Following the Rate directions over uneven ground

The [new Mars flight](../../../../tests/roughRecovery.test.ts) checks the
ordinary crossing cue above 5.2 m, the change to low fuel and a landing
after the first clear patch passes. It failed on `e5d337db` at the first
crossing reading. The empty result from `lowRateCue` let the panel ask
the pilot to stop immediately.

## Matched simulations

Boat `bx_rpewm5yj` ran the G177 guidance at `e5d337db` and the G178
guidance from `705aadc9`. The temporary OP123 pilot used Sandbox seed 1,
local gravity and unrounded hover fuel, 60 Hz physics and 10 Hz readings.
It used the real landing controller, terrain, advice functions and Rapier
gear, with a model of the ordinary panel hints. A changed action cancelled
the pending tap. Support had to persist for another half second with
full integrity. Each 24-flight row covers the [six G177 sites](../G177/HANDOFF.md#other-matched-flights)
and four cardinal headings at 1 m/s.

| Start and hover budget | Reaction | G177 | G177 ignoring early stops on rough ground | G178 |
| --- | --- | ---: | ---: | ---: |
| Hover at 8 m, 60 s | 2 s per tap | 22/24 | 24/24 | 24/24 |
| Settle from 6 m, 36 s | 0.3 s to stop, then 2 s | 17/24 | 24/24 | 24/24 |
| Rate −0.2 m/s from 6 m, 36 s | 1 s per tap | 17/24 | 24/24 | 24/24 |
| Hover at 5.5 m, 36 s, south only | 3 s per tap | 6/6 | 4/6 | 4/6 |

The two 8 m losses were westbound on the first Mars site and roughMoon.
On Mars the pilot stopped three times over uneven ground and ran dry.
G178 allowed a stop at 21.8 s on the second clear patch and a landing
with 67.57 kg. Both 6 m starts lost the same seven routes on G177.
These were south and west on the first Mars site, north and east on
Mercury and the G170 Moon site, and west on roughMoon. Both northbound
G170 recoveries on G178 landed dry.

For comparison, the early G178 candidate (`38267c08`) also flew the
6 m Settle with a 0.3 s stop and **one** second for later taps.
It landed 24/24 against 19/24 on G177. With one second for every tap,
the OP123 script's −0.3 m/s descent on 36 s of fuel gave 24/24 on both
versions and −0.2 m/s on 60 s of fuel went from 23/24 to 24/24.

On the southbound Mars regression, the pilot stopped Settle at 1.5 s
and moved at 4.7 s. G177 prompted a stop at 6.8 s over uneven ground.
The next move came at 14.1 s and the ship crashed dry at 37.4 s.
G178 kept **Zero rates once clear** as the fuel prefix appeared at
9.9 s. The first clear patch lasted 1.8 s. The pilot selected Settle
on the next patch at 20.8 s and landed with 15.59 kg.

## Limits and losses

The 5.5 m cases confirm the tradeoff in G177. At
[roughMars and roughMoon](../../../../tests/landingReserve.test.ts)
G177 started the stop timer before the site cleared. Both ships stopped
at 6.2 s and landed with 55.21 and 24.61 kg respectively.

- On Mars G178 first cleared at 6.3 s. After stopping at 9.3 s the
  pilot had only two seconds to take Settle before the site changed.
  A later clear patch also passed too quickly. The ship crashed dry
  at 37.2 s.
- On the Moon the low-fuel Settle cue replaced the pending stop.
  The pilot chose Settle at 12 s. The next rough stop lasted only
  1.2 s. Integrity reached zero at 22.7 s with 23.66 kg remaining.

OP123 treats clear ground during a traverse as a stop prompt. On the
[panel](../../../../src/ui/landing.ts), **Reduce drift below 0.5 m/s**
can hide **Zero rates to stop drift**. With a pilot who needs explicit
Zero rates wording, the 8 m comparison was 22/24 on each side. G178
recovered Mars and roughMoon but lost westbound Io and the G170 Moon
flight. Both ran dry. The other three rows were unchanged. This
additional check used the early G178 candidate. Its gap check
was rewritten in `705aadc9` to reject NaN.
No browser, physical input or live service was used.

## Verification

The Boat checkout also included the flight HUD mock from `cffd2e72`
for type checking and the G178 braking tests. All 107 tests in seven
suites passed, including all 14 rough recoveries. Prettier, ESLint
and all three TypeScript checks passed. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot --no-color
node_modules/.bin/prettier --check tests/roughRecovery.test.ts
node_modules/.bin/eslint tests/roughRecovery.test.ts --max-warnings 0
pnpm run typecheck
```
