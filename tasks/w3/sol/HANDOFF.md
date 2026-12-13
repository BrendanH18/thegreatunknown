# W3 Sol · M2 data candidate

Implementation `5ed6cad2cd0e91e9cb19bbe4194b77295c955aab` on the supplied
A003 staging base. The verification log records the pushed head including
this handoff. Only `solarSystem()` crosses the stream boundary. It returns
fresh, validated records for the Sun, eight planets, Pluto, 23 moons and
a massless belt. W4 owns SOIs and propagation. W2 owns belt tracers.

## Evidence

- Boat bx_95c74j8b, 34 Sol tests and six existing tests passed, plus
  format, lint, strict typechecking and Vite build. Vite warns about
  the existing render chunk. Sol has no rendering or screenshot changes.
- Earth 365.2543923 days, Moon 27.2846058 days with combined GM.
  Eight independent Horizons position fixtures pass within 1 m per axis.
  Greenwich differs by ~0.0013° from ITRF93. Pluto's flipped pole preserves
  angular velocity and the IAU prime ray. W10 still needs the W1 integration test.
- Ignored `artifacts/w3/sol/` has source, regeneration, physics, standalone
  Vite library timing/size and head verification logs. The isolated library
  was 7,470 bytes gzip in preflight. Production integration is pending.
- Merge [provenance](../../../src/universe/data/PROVENANCE.md) into credits
  before distribution. NASA/JPL, PDS/SETI, ESA and USNO/IERS public data
  are outside Socket Firewall coverage. No project dependencies added.

## Limits

Primary centres follow system barycentres. The Moon retains J2000 position
with a +3.56 m/s speed adjustment for mean orbital size. Fixed Kepler orbits
and spin rates drift apart. Hyperion uses a labelled illustrative roll.
Some temperatures, thin gas profiles, cutoffs and colours are estimates.
