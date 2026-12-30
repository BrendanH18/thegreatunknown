# G67 · Correcting an armed first burn

OP04 reproduced on the production bundle at `f14fc63b`. A guest scanned
Earth, collected dust, added Prograde 20 m/s and executed. After two
seconds the pilot aborted, pressed **M** and typed 60 s. [Orbit gave no
Prograde hint](before-retimed.png). Updating to 10 m/s and executing
directly finished the burn with [step 2 still open](before-completed.png).

At `37165c2b` the lesson retains the identity of its own mistaken burn
until firing. An accepted edit of that node during a paused countdown
can also start a fresh forecast. After Abort the lesson highlights
[T+](reopened.png) and then [Prograde](retimed.png). The pilot must
still execute. Credit requires the verified forecast, actual firing,
completion, fuel spent and a higher apoapsis. Physics, controls and
saved data are unchanged.

## Checks on Boat `bx_8x8c3ggt`

- Chromium reproduced the missing credit after Abort, after editing
  while armed, and after arming T+65 s and aborting eight seconds later.
  The first timing probe checked the completion notice after it faded.
  Repeating at 59 s after the second Execute confirmed completion at
  0.000 m/s remaining without credit.
- Chromium and Linux WebKit each flew all three corrected routes on
  the rebuilt bundle. Both 20 m/s cases reached [step 3](completed.png)
  after Update and direct Execute, then offered Replay after reload.
  The T+65 s case used **M** and [executed at T+57 s](coast-ready.png)
  without editing. All six reached the result with 17,944 kg left.
  Captures are Chromium, 390 × 844, touch emulation, Low detail and the
  project test clock. All runs used guest flights and local previews.
- All six new recovery cases failed before the fix. All 115 focused
  tests passed afterwards, including a replayed custom countdown,
  partial thrust, invalid forecasts, manual takeover and warp. The 18
  OP04 probes showed credit after correcting Prograde alone, steering
  cancellation or a paused edit. Uncorrected 20 m/s and uninterrupted
  T+65 s burns earned none.
- Type checks, scoped ESLint, Prettier and the production bundle passed.
  Vite reported large chunks. The final rebuild matched the tested
  output byte for byte. No native devices, accounts or full suite in
  this pass. Steering cancellation was checked in simulation.

## Repeat the focused tests

```sh
pnpm exec vitest run src/game/tutorial.test.ts src/game/firstOrbit.test.ts src/flight/actions.test.ts
pnpm run build
pnpm exec playwright test tests/e2e/orbit-lesson.spec.ts --project=chromium --project=webkit -g 'arming 20 m/s' --workers=2
```

The extra timing probe used the same opening as the [browser tests](../../../../tests/e2e/orbit-lesson.spec.ts).
Add 10 m/s at T+65 s, execute, advance 480 ticks, abort and open Orbit.
Execute the saved node directly and advance 3,540 ticks to check completion.
