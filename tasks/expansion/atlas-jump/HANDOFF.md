# Galaxy Atlas and jump readiness

This task covers destination availability, departure checks and the
jump fuel reserve. Boat `bx_pu437v4g` ran the browser journeys and
`bx_gvncgmt5` ran the full suite and compact phone checks.

## Flight checks

* Compare the nearest 31 stars and the generated sample with the voyage
  resolver. Open Sirius by exact ID and by touch. Its details remain
  available without a price or a jump action.
* In The Great Unknown, seed `42`, earn the drive. Combine 1,000 and
  4,900 m/s burns, then reduce the second burn and check the warning
  clears. Check an expensive Mars transfer, a refused route and a safe
  lunar route with the same drive in Sol.
* Review Sol while paused at 2× and cancel. Flight resumes at 1× with
  18,000 kg. Review again from warp and confirm. Arrive with 17,500 kg.
  A separate test holds the atlas open at a fixed time through review
  from 1,000× and checks that no fuel is charged.

Use `TGU_ATLAS_PROOF=1` with the `atlas-route` and `jump-readiness`
Playwright specs to save captures under `artifacts/ops/atlas-route`.
Phone and touch coverage uses browser emulation. The reserve is an
estimate based on planned Δv, including Autopilot margins. It does
not account for subsequent manual flying.
