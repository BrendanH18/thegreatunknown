# G87 · Refuelling before a late capture

Apply `a8a19bdb` and `f0ac1282` together on `8a7052c4`. The first change
alone also suggested fuel an hour after an outbound Mars flyby. The
second preserves the missed-pass refusal when no periapsis is ahead.

## Jupiter replay

At `arrivalTime`, use the Sandbox engine and a Jupiter periapsis of
1.223 radii with 4,432 m/s hyperbolic excess speed. Propagate back 60 s.
With 953 kg the original estimate said **Flying past Jupiter too fast
to stop** and offered no help. Refilling in place and flying the same
approach with the real guidance and stepper reached orbit with
1,303.70 kg left. OP29 saw about 1,309 kg. The replay used the rounded
inputs in the report.

The ship could no longer turn in time for a burn centred on periapsis.
It still had time for the late alternative. The lowest estimated cost
at the first late burn centre was 724.78 m/s. The search allows that
estimate to use 98% of the braking budget. With 715.59 m/s available
and 25 m/s held for steering, the shortfall was 48.98 m/s.
At 1,010 kg the margin still left a 9.35 m/s deficit. At 1,025 kg the
solver offered late capture.

The solver now checks the turn time at each rejected burn's own centre.
It keeps the lowest timely overrun from the periapsis burn, the late
estimate including its margin, or the simulated late burn. Only the
immediate burn determines the turn time. The existing sliced full-tank
check must still succeed on this approach before the draft can say
**Too little fuel to brake at Jupiter** and Sandbox can offer
**Service → Refuel**. No change to transfer search, flight controls,
prices, physics or saves was needed.

The [regression tests](../../../../tests/autopilot/brakingFuel.test.ts)
also change the ephemeris sample at every yield, check the old refusal
cannot engage after fuel changes, then request a fresh quote and fly it.
The separate Jupiter pass with 121 s remaining still refused both tanks
without a fuel flag. The bound Io return with 10 s remaining kept its
timing explanation.

## Verification on Boat `bx_zzfu85cj`

On the combined commits the following checks passed.

- `pnpm run typecheck`
- `pnpm exec eslint --max-warnings 0 src/autopilot/arrival.ts tests/autopilot/brakingFuel.test.ts`
- `pnpm exec prettier --check src/autopilot/arrival.ts tests/autopilot/brakingFuel.test.ts`
- `pnpm exec vitest run tests/autopilot/brakingFuel.test.ts src/ui/jumpReserve.test.ts`
  passed all 32 cases, including the outbound Mars refusal.
- `pnpm exec vitest run src/autopilot src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts src/ui/jumpReserve.test.ts tests/autopilot`
  passed 447 tests in 16 files.

A temporary trace counted full-tank checks in both the sliced generator
and the cockpit estimate. Each estimate at 953 and 1,010 kg ran one
check. Each sliced generator yielded 249 times. At 1,025 and 18,000 kg
the solver ran no extra check. G83's 350 kg priced refusal in Jupiter's
frame took seven yields and no extra check. Its 361 kg refusal still
used one check and 283 yields. The trace stayed on Boat. Deletion was
confirmed by a 404 lookup at 10:41 UTC on 28 December 2026.

The checks ran in `~/repair` with the supplied dependencies. The tests
set fuel directly and call the advice function with the Sandbox journal.
They do not exercise the Service button, a browser or a live account.
The deficit describes the failed estimate. It does not guarantee a
particular minimum refill because the burn changes with the ship's mass.
