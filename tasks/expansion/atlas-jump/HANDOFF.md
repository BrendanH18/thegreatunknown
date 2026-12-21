# Galaxy Atlas and jump readiness

This task covers destination availability, departure checks and the
jump fuel reserve. Boat `bx_pu437v4g` ran the browser journeys and
`bx_gvncgmt5` ran the full suite and compact phone checks.

## Flight checks

* All 4,076 stars in the seed-0 sample matched the voyage resolver.
  Five of the nearest 31 stars support travel. Look up
  [Sirius](../../../docs/evidence/atlas-jump/sirius.png) by ID or touch.
  Its details remain available without a price or an enabled jump action.
* In The Great Unknown, seed `42`, earn the drive. Combine 1,000 and
  4,900 m/s burns, then reduce the second burn and check the warning
  clears. Check an expensive [Mars transfer](../../../docs/evidence/atlas-jump/mars.png),
  a refused route and a safe lunar route with the same drive in Sol.
* [Review Sol](../../../docs/evidence/atlas-jump/review.png) while paused
  at 2× and cancel. Flight resumes at 1× with
  18,000 kg. Review again from warp and confirm. Arrive with 17,500 kg.
  A separate test holds the atlas open at a fixed time through review
  from 1,000× and checks that no fuel is charged.
* Apply a 6,117 m/s burn, then use manual thrust to put it over budget.
  The pilot sees how to fix the plan in Orbit. Closing the atlas leaves
  the pilot's pause intact.

Use `TGU_ATLAS_PROOF=1` with the `atlas-route` and `jump-readiness`
Playwright specs to save captures under `artifacts/ops/atlas-route`.
Phone and touch coverage uses browser emulation. The reserve is an
estimate based on planned Δv, including Autopilot margins. It does
not account for subsequent manual flying.
