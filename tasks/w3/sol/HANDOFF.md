# W3 Sol · C103 revision 2

Implementation `b3892663e94dab7086626909a669be16fb71086f` follows the
reviewed candidate `35176eb`. Merged reviewed main for ancestry. Only
`solarSystem()` crosses the stream boundary. It returns a fresh validated
Sun, eight planets, Pluto, 23 moons and a massless main belt. W4 owns SOIs
and propagation. W2 owns belt tracers.

## C103 correction

Instantaneous elements implied the wrong mean motion for fixed ellipses.
All 32 orbits now retain J2000 position and velocity direction with speed
fitted using individual parent plus child GM. The 21 synchronous moons
follow mean PCK W. The other 11 orbits use SSD sidereal periods. Earth is
365.256355 days and the Moon 27.32166171 days. Hyperion tumbles in reality.
Its labelled 13-day roll is independent of its 21.276658-day orbit.

## Evidence

- Boat bx_95c74j8b. All 74 Sol tests passed. See ignored
  `artifacts/w3/sol-r2/verify.log` for exact pushed SHA and full checks.
  `regeneration.log` covers repeat generation and corrupted kernel copies.
- `fit.log` compares original and fitted orbits. `locks.log` checks W1
  rotation and W4 propagation at 256 phases per synchronous moon. Worst
  reference position residual <9 mm, relative period error <3 × 10⁻⁸.
  Mean spin slip <10⁻⁹ °/year. At equivalent phases ~100 years apart
  longitude differs by <2 × 10⁻⁸ °. These measure model consistency.
- Seven Horizons site rays include Greenwich and flipped Pluto/Charon.
  No visual changes. Existing renderer chunk size warning remains.
- [Sources, units and approximations](../../../src/universe/data/PROVENANCE.md)
  are linked in CREDITS.md. Public scientific references are outside
  Socket Firewall package coverage. No dependencies added.

## Limits

The largest speed change is −25.07 m/s for Mimas. The largest fractional
change is +0.4151% for the Moon. Fixed planes and apsides omit perturbations,
and primary centres follow system barycentres. Optical libration remains
(~13° peak to peak for the Moon). Physical libration is frozen at J2000.
Some temperatures, thin gas profiles, cutoffs and colours are estimates.
