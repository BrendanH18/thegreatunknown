# G174 · Braking and moving over uneven ground

On `a7feed92` the ordinary landing panel called for a climb below 5 m
even when the low-fuel warning would have recommended Zero rates. At
3.1 m the warning also lost the sidestep after the ship had stopped
descending. Both paths now use the same [Rate decision](../../../../src/ui/landingRisk.ts).
The [panel](../../../../src/ui/landing.ts) gives the fuel warning priority
and keeps the ordinary climb fallback for steep slopes and unsafe moves.

Over uneven ground the deck calls for **Rough · Zero rates** from 5.2 m
down to 3.5 m on a powered Settle or slower Rate descent. After Zero
rates, a slow move stays available in powered free flight if the
projected stop clears the 3 m gear handover. Rate damps vertical speed
at 1.5/s. From 3.1 m, falling at 0.04 m/s leaves about 3.07 m.
Falling at 0.2 m/s would reach the gear first. The estimate assumes
unchanged terrain. The pilot chooses a direction and still needs to
watch the gap. No controller, contact or touchdown limits changed.

## Checks

Boat `bx_9gx923jk`. The [focused tests](../../../../tests/landingBraking.test.ts)
follow the controller through three seconds of descent with an injected
site warning. Separate readings compare 45 and 27 seconds of hover
budget through Zero rates, sidestep, clear ground, braking and rest.
They also check loss of power, steep slopes, excessive drift, tilt and
gear handover. The previous test expected a bare hazard at 3.1 m even
at rest. It now distinguishes a powered hover from a fall into contact.

G175 owns the end-to-end Io replays and paired comparisons. G176 owns
the touch panel checks. No browser or physical device work in G174.

All 101 tests in seven suites passed. Scoped Prettier and ESLint and
both TypeScript checks passed. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot
node_modules/.bin/prettier --check src/ui/landingRisk.ts src/ui/landing.ts tests/landingBraking.test.ts
node_modules/.bin/eslint src/ui/landingRisk.ts src/ui/landing.ts tests/landingBraking.test.ts --max-warnings 0
node_modules/.bin/tsc -p tsconfig.node.json
node_modules/.bin/tsc -p tsconfig.json
```
