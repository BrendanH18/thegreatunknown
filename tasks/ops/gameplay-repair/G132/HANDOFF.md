# G132 · Orbital Approach at warp

On `9d8b5dee`, 40 ticks of a deferred check at 100× advanced the ship
66.7 seconds. A second Approach tap after 15 ticks of idle planning ran
two slices on tick 16. At one batch per tick, all five idle checks from
7,900 to 18,000 kg stopped on tick 302. The corresponding quotes took
399 to 588 batches. The first 12 new regressions failed on that build.

## Handover

Approach slows a pilot's coast to 1× once, including a coast to an armed
burn. Refusal leaves the hold, trim, plan and guidance in charge. Warp
stays at 1× unless the pilot changes it. A program already flying keeps
its own speed and cap. If warp is still active or the pilot speeds up
during the check, the deck advises retrying at 1×. Repeating Approach
keeps the existing check or orbital descent.

A slow rehearsal still compares the live ship to the unpowered path
within 10 m and 5 m/s. It checks the frame, mass, engine, fuel, orbit
and available Δv. With manual trim, spending over 5 m/s during the check
ends it early. The deck advises retrying at 0% thrust and leaves power on.
Small changes can still pass. Only a successful request takes over.
After five seconds, an accepted idle check plans the first leg afresh
to retain alignment time. This can shift the braking pass over different
terrain. Faster idle checks keep their original epoch. The later fuel
check before braking remains in place.

## Verification

The [29 Approach cases](../../../../tests/orbitalApproach.test.ts) include
70% and 100% trim, Cut and retry, a plan 5,000 s ahead, both armed and
unarmed, a running automatic coast, repeated taps, a 20 m displacement
after tick 310 and station service. The full targeted run passed 275
tests across 11 files with three Vitest workers. It also covered landing
refusal and journeys, descent warnings, panel descent, flight actions,
autopilot, ticks, surface, flight plan and local autopilot. Project
typecheck, scoped ESLint and Prettier passed. The three tested files
matched the local Git blobs.

In a separate headless flight probe I repeated Approach on tick 15.
After yaw, settling on Damp and selecting warp, the 104 km / 12,000 kg
flight at 10× and the 107 km flights at 100× / 14,000 kg and 1,000× /
12,000 kg each flew one burn and reached an 8 m hover. With a simulated
slow clock forcing one batch per tick throughout, the idle 107 km /
8,300 kg flight reached its first leg after 519 ticks and hovered at 8 m.
The 7,900 kg flight kept its entire tank with no legs and a fuel refusal.

Boat `bx_e7q88j2f` returned 404 after deletion. The slow clock tests
exercise scheduling, not device performance. The lead owns browser
interaction, combined verification and independent review.
