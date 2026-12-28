# G117 · Keep the interruption newer through jump and service setup

## Cause

The production Chromium trace from `c74f73f1` shows the released v3
Earth flight recovered into revision 1 at `1798464310551`. Its recovery
key cleared. The other tab then left a Sandbox interruption targeting the
Moon at `1798464336001`. By the next read, Earth had saved revision 2 at
`1798464336784`, 783 ms later. The Sandbox copy was intact. The test
failed before choosing Continue or requesting the jump.

A disposable Chromium probe on Boat kept both tabs open after the
interruption and observed the game's real 30-second coast callback.
The original tab was visible. With the old setup its revision advanced
from 1 to 2 and the same timestamp assertion failed. The writer correctly
saved a coasting flight. No product change was needed.

## Change

Open Flights on the recovered Earth flight, as the two Sandbox cases
already do. The game pauses the ship there. All three cases now verify
the saved slot before the second tab flies, check the same slot again
after the interruption and require the interruption to be strictly newer.
The second tab still selects the Moon and receives pagehide in the same
task. The interrupted arrival digest, fuel checks, real reload, comparisons
of the slot, backup and interruption, and history checks remain in place.
No production timer or test timeout changed.

## Checks

Boat `bx_yqnkeznb` used the production bundle with the delta from
`c74f73f1` through `6a85853e`. Vite reported the existing large-chunk
warning. TypeScript, scoped ESLint and Prettier passed. The test file
matched the isolated checkout by Git object ID.

```sh
TGU_SCREEN_MATRIX=1 PWTEST_SHARD_WEIGHTS='4:5:3:4' pnpm run test:e2e \
  --project=chromium --project=webkit --workers=2 mode-start.spec.ts \
  -g 'survives refresh during|refresh during a jump after'
```

All six checks passed. Continue Earth reached 17,500 kg, reopened First
Light and saved Mars without losing the Sandbox interruption. Load Sandbox
reached 18,000 kg and reopened the spent slot targeting Earth. Start over
reached 17,833 kg and asked again about the occupied Sandbox slot.

The disposable probe also ran the revised paid jump and service tests
in Chromium and Linux WebKit. It wrapped the original page's 30-second
interval without changing its delay, signalled after the callback ran
and compared storage on both sides of that callback before closing the
other tab. Both pages remained open and the original was visible.
All four checks passed in 38.7–48.5 seconds with the slot, backup and
interruption unchanged across the callback. The probe is outside the suite.

These were software-rendered guest flights with a synthetic pagehide
and a real reload. Physical tab termination, live accounts and native
Apple devices were outside this check. Deleted the Boat and confirmed
a subsequent lookup returned 404.
