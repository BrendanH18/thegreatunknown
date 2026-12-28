# G169 · Delayed reactions while braking over uneven ground

The [seven flights](../../../../tests/roughRecovery.test.ts) in `52173424`
use the Sandbox controller, terrain and gear with seed 1. The pilot
reads the active Rate deck at 10 Hz and physics advances at 60 Hz.
The first warning must stay visible until the final Settle tap.
A changed action cancels the pending tap. Settle and Try Settle use
the same control. Each landing must stay supported at full integrity
for another half second.

## Paired results

On `bed4fce5`, the three original G167 flights and the last-chance
flight passed. Both northbound flights offered **Settle −0.5 now**
while still braking. On Io the fuel cue disappeared with 68.3 kg left.
With [G168](../G168/HANDOFF.md) at `e48025ac`, all seven passed.

| New flight | Seconds per tap | Pilot response | Fuel at support with G168 |
| --- | ---: | --- | ---: |
| Mercury, 3.97 m | 2 | Brake northward drift, then continue north | 42.15 kg |
| Moon, 4.01 m | 3 | Brake northward drift, then reverse south | 7.08 kg |
| Io, 4.71 m | 2 | Select Settle early, stop on the rough warning, then move south | 9.96 kg |
| Mercury, 4.14 m | 3 | Cross a short clear patch heading east, stop on the next and try Settle | 0 kg |

The tests start with fixed fuel masses. I also replayed selected
OP109 starts using its original hover budgets. At 44.803728° N,
105.399566° E on Mercury the original pilot tapped Zero rates at 2.6 s and
selected Settle at 4.7 s. The fuel cue disappeared at 4.8 s. At
5.2 s the deck called for a climb. The pilot climbed and ran dry.
With G168 the pilot saw **Stopping drift**, moved north at 7.2 s,
tapped Zero rates again at 14.5 s and selected Settle at 16.6 s. The ship
landed with 42.1 kg. The three-second lunar replay also changed
from a crash to support.

At the last Mercury site the pilot tapped Zero rates at 18.5 s and
Settle at 21.6 s. Waiting one extra second for that final tap let
the cue expire at 22.4 s. The pilot missed the descent and crashed.
Direction remains a pilot choice. These are selected controller
flights without browser, physical device or saved-file I/O.

## Checks

On Boat `bx_unvzxhxv` with G168's landingRisk, landingReserve and
landingBraking files over `bed4fce5`, all 95 tests in seven suites
passed. Scoped ESLint, Prettier and Node TypeScript passed. Boat
returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot
node_modules/.bin/eslint tests/roughRecovery.test.ts --max-warnings 0
node_modules/.bin/prettier --check tests/roughRecovery.test.ts
node_modules/.bin/tsc -p tsconfig.node.json
```
