# W4 analytic conics · C104 R2

Use parent-relative J2000 ecliptic SI states, combined GM, absolute seconds
and distinct output vectors. Require positive q and GM, nonnegative e,
finite radians and representable double intermediates. Supply D + D³/3
at e = 1. Only ellipses repeat. Singular states throw RangeError.

## Accuracy and limits

- Run `python3 src/physics/oracle.py` in Boat with Node 24. It checks 199
  states against 88-digit bisection, true-anomaly velocities and sequential
  rotations. Relative vector errors stayed below 1e-15 within one turn and
  on escapes. After 56 million turns period rounding raised these to 2.51e-8
  (position) and 1.87e-8 (velocity). Distant hyperbolic positions lose
  absolute precision even with small relative error. At M = 1e12 the
  difference from the rounded reference was 572 m at about 4.67e18 m.
- The solver uses the linear limit for tiny signed anomalies and solves
  directly for the offset from apoapsis. Math.PI means exact half-turn.
  Phase rounding can dominate the low velocity of a highly eccentric
  ellipse near apoapsis. Nearly radial r × v may lose all precision.
- Use period or energy to classify the orbit. Eccentricity can round to
  one on either side of escape. Diagnostics report zero energy within
  8 × Number.EPSILON × GM/r of zero. Periods there are ill-conditioned.
- Earth and Moon period errors were 0.000096% and 0.137%. Both lunar GM
  choices pass the observational tolerance. The new test checks the
  two-body period and half-orbit position with and without lunar GM.

## Allocation evidence

Run `node --trace-gc --expose-gc src/physics/probe.mjs` in separate processes
with default matching field order, `--different-order` and `--shared`.
On Boat Node 24.22.1, development runs recorded 7, 0 and 14 scavenges
respectively per million warmed pairs. Separate `--sample` runs attributed
roughly 15 MB to describe with matching order. This is consistent with V8
boxing number-or-null fields. Sampling cannot establish the object type.
The normal path uses scalars and caller storage. Neither separate records
nor a collection-free trace guarantees zero allocations. Profile actual
callers in target browsers before relying on a frame budget.

See `artifacts/w4/conics-r2/` for the pushed SHA, checks, timings, raw GC
traces, allocation estimates and numerical limits. No UI or dynamics changes.
