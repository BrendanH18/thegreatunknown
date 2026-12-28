# G115 · Course correction and capture costs

Reproduced OP53's two prices on the simulated cockpit at `8cafc5ee`.
The [regression](../../../../tests/autopilot/moonPass.test.ts) starts
35,500 seconds before a synthetic prograde Callisto pass with engine
level 3. Only the fuel changes between requests.

- At 100 kg, the original refusal said **Reaching Callisto needs
  92 m/s · 80 m/s left**. The planner had priced only the correction
  and steering reserve. It now says **Correcting course to Callisto
  needs 92 m/s · 80 m/s left**. The deficit remains 11.49 m/s.
- At 115 kg, the pilot can afford that manoeuvre. The same flight
  still reports **Capturing at Callisto needs 755 m/s · 92 m/s left**,
  with a 662.25 m/s deficit. Both requests remain refused.
- The retrograde case still reports **No capture found with a full
  tank**, omits the deficit and offers no refill. The ordinary
  interrupted G110 approach still prices capture at 480 m/s.

Only the incoming moon correction fallback changes its wording.
It replaces the opening word of the existing refusal so the amounts,
rounding and fuel flags come from the same calculation. A change to
the shared **Reaching** prefix will require checking these two tests.
No solver, departure priority, service, fare or engagement rules changed.

## Verification

On Boat `bx_87hsvezs` both wording expectations failed before the fix
and all six moon-pass cases passed afterwards. The two-price example
uses simulated flight controls and synthetic fuel loads. It does not
exercise a browser or a live save.

All 480 tests in 19 files passed with `vitest run src/autopilot
src/flight/autopilot.test.ts src/ui/autopilotPrograms.test.ts
src/ui/jumpReserve.test.ts tests/autopilot`. All three TypeScript
projects passed, along with ESLint (zero warnings) and Prettier on
both changed TypeScript files. Deleted the sandbox at 12:54 UTC.
The follow-up lookup returned 404.
