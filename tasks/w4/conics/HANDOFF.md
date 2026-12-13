# W4 analytic conics

Review the W4 commit on top of the combined A002 and F010 base. Only
`propagate` and `describe` ship here. Dynamics, rails, numerical integration
and application wiring remain separate. There is no visual change.

Use parent-relative J2000 ecliptic SI states, combined GM and absolute
seconds. Supply distinct position and velocity outputs. All angles are
finite radians. Positive q and GM, nonnegative e and representable double
intermediates are required. Only ellipses repeat. At e = 1 supply Barker's
D + D³/3. Invalid or singular inputs throw RangeError.

## Boat evidence

Node 24.22.1, Linux x64, bx_htbb8d4j. Frozen install through sfw, format,
lint, 16 physics tests plus two tooling tests, strict typecheck and build
passed on the development tree. See `artifacts/w4/conics/` for the final
checkout log, reference generator, comparisons and raw GC traces.

- Independent closed-form states and 193 comparisons with 88-digit Python
  Decimal bisection, true-anomaly velocities and sequential rotations.
  Maximum relative vector errors below one revolution, including escapes,
  were 2.71e-15 in position and 2.73e-15 in velocity. The 56.27 million
  revolution case reached 2.51e-8 and 1.87e-8 as period rounding accumulated.
- Earth 365.256350 d (0.000096% error), Moon 27.284606 d (0.137% error).
  The two-body model omits solar perturbations of the Moon. Test constants
  come from [JPL parameters](https://ssd.jpl.nasa.gov/astro_par.html)
  and [lunar elements](https://ssd.jpl.nasa.gov/sats/elem/).
- Run `node --expose-gc --trace-gc src/physics/probe.mjs`. Five warmed
  million-pair runs took 228–245 ms (median 229 ns per propagate + describe).
  No collections inside those measured loops. The solver uses scalar
  temporaries and caller storage. With `--shared`, alternating null and
  numeric fields in one Orbit produced 14 collections on this V8 build.
  Prefer separate bound and unbound output records in tight loops.

## Precision limits

Absolute timestamps eventually lose fractional seconds. Near escape,
`describe` treats energy within 8 × Number.EPSILON × GM/r of zero as zero.
Periods are ill-conditioned there. Nearly radial states lose precision in
r × v. Worst relative periapsis error was 9.25e-9 at e = 30 after 1e11 s.
All 3,635,044 sweep propagations completed. In 2,553 extreme parabolic
stress samples above 1e48 Barker units the rounded cross product vanished
and diagnostics rejected the state as radial. No browser timing claim.
