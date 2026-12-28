# G160 · Bringing the first bearing back to the pads

28 December 2026 UTC · Boat `bx_4rk588jt` at `091365c1`. The local base
`2477da30` added assignments only. No application changes.

## A short climb and a safe return

Use Launch. At 6 m Pad gap, To orbit refused on all four moons. Keep
Rate and set Vertical as below. Cut at the indicated Pad gap, close the
panel and Scan the targeted moon at 1×. Reopen the landing panel after
the reading. The flights below allowed 10 seconds to read it.

| Site at longitude 0° | Rate | Cut at Pad gap | Fuel after reload |
| --- | ---: | ---: | ---: |
| Deimos 15° N | +3 m/s | 89 m | 17,945.22 kg |
| Mimas 0° | +10 m/s | 1,615 m | 17,785.33 kg |
| Enceladus 30° S | +10 m/s | 2,042 m | 17,672.78 kg |
| Miranda 15° S | +10 m/s | 1,903 m | 17,743.57 kg |

The gaps are site specific. Round up the difference between the terrain
bound and the altitude on the pads, then add 50 m.

- **Deimos only.** Keep the ship upright from Launch, with no steering
  after Cut. Hold **Back** (default O) until Up changes to Down, about
  46 seconds, then release. The translation jets brake the climb. Without
  Back, Approach alone coasted out of Deimos into the Mars frame about
  870 seconds after launch. A separate attempt with Zero rates within
  1.25 seconds of Launch succeeded but left little time to act.
- Choose **Auto → Approach**. On Mimas, Enceladus and Miranda the ship
  kept rising to 2,467, 2,497 and 2,574 m Pad gap before falling back.
  Wait for **Hover · take control to land** near 8 m over clear ground.
  Choose **Rate → Settle −0.5** and wait for stable support. On Deimos
  this last step took about 192 seconds.

All four also recovered after a 3 s late Cut and a 30 s delay after
the reading. For that run the larger three used a 3 km target and
cut at 3,030 m. On Deimos, Cut at 98 m, release Back at Down 0.1 m/s,
then choose Approach 3 s later. The HUD already reported a critical
“Impact risk · Check periapsis” at Cut on every moon. At scan completion
the same alert also returned “First bearing recorded · Coast 45° and scan
again at 1×”. The landing panel gave no descent warning while rising.

## Recovering an earlier Level climb

The G155 fast departures still allowed a landing. After the 3 km scan,
stay at 1× and wait for **Down**. Select Approach on descent through
4.5 km Pad gap, then use the same hover and Settle sequence. All three
rose beyond the 5 km limit for local Approach before returning.

| Moon | Up at Cut | Peak gap | Launch to 4.5 km inbound | Fuel after reload |
| --- | ---: | ---: | ---: | ---: |
| Mimas | 30 m/s | 7.89 km | 884 s | 17,656.37 kg |
| Enceladus | 100 m/s | 55.17 km | 2,312 s | 16,895.72 kg |
| Miranda | 100 m/s | 93.50 km | 4,166 s | 16,906.72 kg |

## Evidence and limits

Temporary cases in the Boat copy of `tests/surfaceSurvey.test.ts` ran with
`node_modules/.bin/vitest run tests/surfaceSurvey.test.ts -t G160 --reporter=verbose`.
Use its `land` helper with up to 500 s for Deimos gear support. Seed 1,
stock Exploration, set 18,000 kg once after flying the final 25 m.
Scan, Collect, file First light, accept Two bearings, then restore from
the pads with `openFlight`. Each successful flight retained full integrity
and the first proof through `verifyFlight` and `resume` after touchdown.
These checks use real simulation and journey recovery with substitute
devices, display and storage. They do not cover durable writes, layout,
the second reading or arbitrary ship attitudes.

The [regressions](../../../../tests/bearingRecovery.test.ts) cover Deimos
and Enceladus through verification of the landed record. The temporary
cases were removed before these checks. All 12 tests passed together.

```sh
node_modules/.bin/vitest run tests/bearingRecovery.test.ts tests/surfaceSurvey.test.ts --reporter=verbose
node_modules/.bin/tsc -p tsconfig.node.json
node_modules/.bin/eslint tests/bearingRecovery.test.ts --max-warnings 0
node_modules/.bin/prettier --check tests/bearingRecovery.test.ts
```
