# G128 · Rehearse orbital Approach before spending fuel

On Boat `bx_d5a4qphq` I put the stock Sol ship in a circular lunar orbit
at 107 km with seed 1, the arrival epoch, heading east and 7,900 kg aboard.
At `669ebb25`, Approach flew four legs including two burns and finished
with 7,746.98 kg in a 107 × 107 km orbit. The deck reported too little
Δv to hover. The repaired flight kept all 7,900 kg, flew zero legs and
gave the 250 m quote's refusal after 45 planning slices in this run.
At 8,200 kg the quote also refused. At 8,300 kg it allowed the trip with
about 10 m/s to spare and the real flight reached an 8 m hover.

## Handover

G124's cheap rejection still runs first. When the orbit is bound and
periapsis clears the highest terrain, the computer runs the existing
Descend and hover quote before the first leg. Each slice targets 2 ms,
with at most 64 batches even on a coarse clock. Planning temporarily
limits landing pace to 1×. An accepted dialog quote needs no repeat.

An idle pilot sees the usual engagement notice and can take over during
planning. Closing the deck leaves this engaged flight running. A failed
check reaches the HUD and the reopened deck. The initial leg keeps its
original planning epoch. In an earlier iteration, delaying that epoch
until the rehearsal finished moved the stock delivery's hover away from
the rough patch the test pilot visits. The corrected flight passed.

With trim, guidance, a plan or other controls in use, the deck defers
handover. The previous controls keep flying and can still spend fuel.
A fresh deck command, steering, closing the deck or changing primary
cancels the pending request. Changes of program, phase, plan or guidance
invalidate it. The check also rejects a stale estimate after 5 simulated
seconds, a departure of more than 10 m or 5 m/s from the unpowered
prediction, or a changed engine or dry mass. A fast coast can therefore
require a fresh request at lower warp. Fuel and eligibility are checked
again before takeover. Subsequent manoeuvres still have the existing
late check before braking.

## Emergency paths and evidence

A radial fall or an orbit inside the terrain envelope gets no extra wait
or new fuel veto. The existing quick check and immediate descent planning
remain in charge. A crossing of the envelope does not prove a collision
with the local ground. Changing the reserve for an emergency or trying
to rescue a ship already in contact needs a separate gameplay decision.
No physics, contact handling, shared contracts or saves changed.

The [new tests](../../../../tests/orbitalApproach.test.ts) cover both
fuel boundaries, the HUD and deck, accelerated pace, an armed countdown,
manual trim, cancellation and stale estimates. Both a radial fall and a
fall with 10% of circular speed sideways reached steering on tick one.
The nine-file run passed 226 tests, including the first 13 new cases,
landingRefusal, landingJourney, descentWarnings, panelDescent, flight
actions and autopilot, surface and flightPlan. All 10 local autopilot
tests passed separately. The final 14-case rerun adds the radial fall
and checks the HUD alert itself. Project typecheck, scoped ESLint and
Prettier passed. The four tested files matched the local Git blob hashes.
Boat returned 404 after deletion. These are headless flight checks. The
lead owns combined browser verification and independent review.
