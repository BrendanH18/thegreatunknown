# G178 · Stop once the site clears

This records the first fix for uneven ground. [G181](../G181/HANDOFF.md)
later found a premature stop on steep slopes and during a normal
low-gravity turn. [G183](../G183/HANDOFF.md) covers the final 5 m cutoff.

On `e5d337db`, a pilot who started a slow sidestep over uneven ground
above 5.2 m could immediately see **Zero rates to stop**. Stopping on the
same footprint brought back the instruction to move.

[Rate guidance](../../../../src/ui/landingRisk.ts) now keeps **Zero rates
once clear** through 40 m while a powered, free Rate hover is crossing
known uneven ground. The same decision governs low fuel, including
**Move until clear** when less than three seconds remain beyond descent.
The [help text](../../../../src/ui/landing.ts) still calls out Pad gap
and climbing if needed. It no longer repeats an unconditional stop.

Only the crossing cue reaches higher. An idle hover, a descent, a clear
site and an unsafe traverse keep their separate instructions. The low
hover and fuel windows, 5.7 m descent cue, Settle timing, gear clearance,
fuel reserves and flight physics are unchanged. A fixed heading can
still run out of fuel before the pilot finds a clear patch.

## Verification

On Boat `bx_2dnhsq9s`, three [braking tests](../../../../tests/landingBraking.test.ts)
failed against the base with an empty crossing cue. The new cases use
a Moon Rate flight with controlled readings for the centre and the
surrounding footprint. They cover 5.2 through 40 m, rejection at 40.01 m,
a clear site, low and last-tap fuel, and unsafe or powerless motion.
At exactly 40 m a clear site can still offer Approach with low fuel.

All 106 tests in seven suites passed on the candidate. Scoped formatting,
lint and all three TypeScript checks passed. Browser coverage belongs to
G179 and the comparison flights to G180. No browser or live service was
used here. Boat returned 404 after deletion.

```sh
node_modules/.bin/vitest run tests/roughRecovery.test.ts tests/landingReserve.test.ts tests/landingSite.test.ts src/ui/landingRisk.test.ts tests/panelDescent.test.ts tests/heavyDescent.test.ts tests/landingBraking.test.ts --reporter=dot --no-color
node_modules/.bin/prettier --check src/ui/landingRisk.ts src/ui/landing.ts tests/landingBraking.test.ts
node_modules/.bin/eslint src/ui/landingRisk.ts src/ui/landing.ts tests/landingBraking.test.ts --max-warnings 0
pnpm run typecheck
```
